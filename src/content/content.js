/**
 * AI Privacy Guard — Content script for ChatGPT / Dots, Meta Muse, Claude, and Gemini.
 *
 * Security design:
 * - Placeholder mapping lives ONLY in isolated-world JS memory (never window.sessionStorage),
 *   so host page scripts and XSS cannot steal or poison raw secrets.
 * - Fails closed when replacing text in rich editors fails: cancels submission instead of leaking.
 * - Single-pass placeholder restoration ignores scripts, styles, inputs, and user composers.
 */
(() => {
  'use strict';

  const engine = globalThis.AIPrivacyGuardEngine;
  if (!engine) return;

  let settings = {
    enabled: true,
    categories: { ...engine.DEFAULT_CATEGORIES },
    customTerms: [],
  };
  // Isolated-world only — inaccessible to host page JS.
  let mapping = Object.create(null);
  let lastRoute = location.href;
  let toastTimer = null;

  function resetMapIfNavigated() {
    if (location.href !== lastRoute) {
      lastRoute = location.href;
      mapping = Object.create(null);
    }
  }

  async function loadSettings() {
    try {
      const data = await chrome.storage.local.get(['enabled', 'categories', 'customTerms']);
      settings = {
        enabled: data.enabled !== false,
        categories: { ...engine.DEFAULT_CATEGORIES, ...(data.categories || {}) },
        customTerms: Array.isArray(data.customTerms) ? data.customTerms : [],
      };
    } catch (_) {
      /* keep safe defaults */
    }
  }

  function showToast(text) {
    if (!document.documentElement) return;
    let el = document.getElementById('ai-privacy-guard-toast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'ai-privacy-guard-toast';
      el.className = 'aipg-toast';
      el.setAttribute('role', 'status');
      el.setAttribute('aria-live', 'polite');
      document.documentElement.appendChild(el);
    }
    el.textContent = text;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      el.classList.remove('show');
    }, 2800);
  }

  function isEditable(el) {
    if (!el) return false;
    if (el.tagName === 'TEXTAREA') return true;
    return el.isContentEditable && el.getAttribute('contenteditable') !== 'false';
  }

  function findComposerFor(target) {
    if (target) {
      const scope = target.closest('form, [role="dialog"], article, main') || document;
      const scoped =
        scope.querySelector('textarea:not([disabled]), div.ProseMirror[contenteditable="true"], div#prompt-textarea[contenteditable="true"], div[contenteditable="true"][role="textbox"]');
      if (scoped && isEditable(scoped)) return scoped;
    }
    const active = document.activeElement;
    if (active && isEditable(active)) return active;
    return (
      document.querySelector('textarea#prompt-textarea') ||
      document.querySelector('div#prompt-textarea[contenteditable="true"]') ||
      document.querySelector('div.ProseMirror[contenteditable="true"]') ||
      document.querySelector('div[contenteditable="true"][role="textbox"]') ||
      document.querySelector('textarea')
    );
  }

  function readComposer(el) {
    return el.tagName === 'TEXTAREA' ? el.value : el.innerText || el.textContent || '';
  }

  function writeComposer(el, value) {
    if (el.tagName === 'TEXTAREA') {
      const proto = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value');
      if (proto && proto.set) proto.set.call(el, value);
      else el.value = value;
      el.dispatchEvent(new Event('input', { bubbles: true }));
      return el.value === value;
    }

    el.focus();
    const sel = window.getSelection();
    if (!sel) return false;
    const range = document.createRange();
    range.selectNodeContents(el);
    sel.removeAllRanges();
    sel.addRange(range);
    let ok = false;
    try {
      ok = document.execCommand('insertText', false, value);
    } catch (_) {
      ok = false;
    }
    if (!ok) {
      try {
        el.textContent = value;
        el.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: value }));
        ok = true;
      } catch (_) {
        ok = false;
      }
    }
    return ok && readComposer(el).replace(/\s+/g, ' ').trim() === value.replace(/\s+/g, ' ').trim();
  }

  async function protectComposer(el, eventToCancel) {
    if (!settings.enabled || !el) return { blocked: false, count: 0 };
    resetMapIfNavigated();
    const raw = readComposer(el);
    if (!raw || !raw.trim()) return { blocked: false, count: 0 };

    const result = engine.maskText(raw, {
      categories: settings.categories,
      customTerms: settings.customTerms,
      existingMapping: mapping,
    });
    if (result.count <= 0) return { blocked: false, count: 0 };

    const replaced = writeComposer(el, result.text);
    if (!replaced) {
      // Fail closed: block send instead of leaking raw secrets
      if (eventToCancel) {
        eventToCancel.preventDefault();
        eventToCancel.stopImmediatePropagation();
      }
      showToast('AI Privacy Guard · Could not mask editor text — send paused');
      return { blocked: true, count: 0 };
    }

    mapping = Object.assign(Object.create(null), result.mapping);
    showToast(`AI Privacy Guard · Masked ${result.count} sensitive item${result.count === 1 ? '' : 's'} locally`);

    try {
      await chrome.runtime.sendMessage({ type: 'MASKED_EVENT', count: result.count });
    } catch (_) {
      /* ignore if SW inactive */
    }
    return { blocked: false, count: result.count };
  }

  function isLikelySendButton(btn) {
    if (!btn || btn.disabled) return false;
    const testId = (btn.getAttribute('data-testid') || '').toLowerCase();
    if (/^(send|submit|composer-submit|send-button)/.test(testId) || testId.includes('send-button')) {
      return true;
    }
    const type = (btn.getAttribute('type') || '').toLowerCase();
    if (type === 'submit' && btn.closest('form')) return true;
    const aria = (btn.getAttribute('aria-label') || '').trim().toLowerCase();
    return /^(send|send message|send prompt|submit|ارسال|отправить|gönder|送信|发送)(\b|$)/.test(aria);
  }

  // Enter or Ctrl/Cmd+Enter inside composer
  document.addEventListener(
    'keydown',
    (e) => {
      if (e.key !== 'Enter' || e.shiftKey || e.isComposing || e.altKey) return;
      const el = findComposerFor(e.target);
      if (!el) return;
      if (document.activeElement !== el && !el.contains(document.activeElement)) return;
      void protectComposer(el, e);
    },
    true
  );

  // Form submit interception
  document.addEventListener(
    'submit',
    (e) => {
      const el = findComposerFor(e.target);
      if (el) void protectComposer(el, e);
    },
    true
  );

  // Click on send/submit buttons (covers mouse and keyboard Enter/Space activation)
  document.addEventListener(
    'click',
    (e) => {
      const btn = e.target && e.target.closest ? e.target.closest('button') : null;
      if (!isLikelySendButton(btn)) return;
      const el = findComposerFor(btn);
      if (el) void protectComposer(el, e);
    },
    true
  );

  // Single-pass restoration in assistant replies (rAF batched, skips sensitive/editable tags)
  let restoreScheduled = false;
  function scheduleRestore() {
    resetMapIfNavigated();
    if (restoreScheduled || !Object.keys(mapping).length || !document.body) return;
    restoreScheduled = true;
    requestAnimationFrame(function processBatch() {
      restoreScheduled = false;
      const keys = Object.keys(mapping);
      if (!keys.length || !document.body) return;

      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, {
        acceptNode(node) {
          const parent = node.parentElement;
          if (!parent) return NodeFilter.FILTER_REJECT;
          if (
            parent.closest(
              'script, style, noscript, title, textarea, input, [contenteditable="true"], #ai-privacy-guard-toast'
            )
          ) {
            return NodeFilter.FILTER_REJECT;
          }
          const txt = node.nodeValue || '';
          if (!txt.includes('[')) return NodeFilter.FILTER_REJECT;
          return keys.some((k) => txt.includes(k)) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT;
        },
      });

      const batch = [];
      let n;
      while ((n = walker.nextNode()) && batch.length < 30) batch.push(n);
      for (const textNode of batch) {
        const next = engine.unmaskText(textNode.nodeValue, mapping);
        if (next !== textNode.nodeValue) textNode.nodeValue = next;
      }
      if (batch.length === 30) {
        restoreScheduled = true;
        requestAnimationFrame(processBatch);
      }
    });
  }

  const observer = new MutationObserver(scheduleRestore);

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    if (changes.enabled) settings.enabled = changes.enabled.newValue !== false;
    if (changes.categories) settings.categories = { ...engine.DEFAULT_CATEGORIES, ...(changes.categories.newValue || {}) };
    if (changes.customTerms) settings.customTerms = Array.isArray(changes.customTerms.newValue) ? changes.customTerms.newValue : [];
  });

  (async () => {
    await loadSettings();
    if (document.body) {
      observer.observe(document.body, { childList: true, subtree: true, characterData: true });
      scheduleRestore();
    }
  })();
})();
