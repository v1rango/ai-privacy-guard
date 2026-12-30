/**
 * AI Privacy Guard — Content script for ChatGPT / Dots, Meta Muse, Claude, and Gemini.
 * Masks sensitive values before submission and restores placeholders locally in replies.
 */
(() => {
  'use strict';

  const engine = globalThis.AIPrivacyGuardEngine;
  if (!engine) return;

  const MAP_KEY = 'ai_privacy_guard_map_v1';
  let settings = {
    enabled: true,
    categories: { ...engine.DEFAULT_CATEGORIES },
    customTerms: [],
  };
  let mapping = {};
  let toastTimer = null;

  function loadSessionMap() {
    try {
      const raw = sessionStorage.getItem(MAP_KEY);
      if (raw) mapping = JSON.parse(raw) || {};
    } catch (_) {
      mapping = {};
    }
  }

  function saveSessionMap() {
    try {
      sessionStorage.setItem(MAP_KEY, JSON.stringify(mapping));
    } catch (_) {
      /* ignore quota errors */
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
      /* keep defaults */
    }
  }

  function showToast(text) {
    let el = document.getElementById('ai-privacy-guard-toast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'ai-privacy-guard-toast';
      el.className = 'aipg-toast';
      document.documentElement.appendChild(el);
    }
    el.textContent = text;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      el.classList.remove('show');
    }, 2600);
  }

  function findActiveComposer() {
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

  function isEditable(el) {
    if (!el) return false;
    if (el.tagName === 'TEXTAREA') return true;
    return el.isContentEditable && el.getAttribute('contenteditable') !== 'false';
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
      return;
    }
    // Rich contenteditable editors (ProseMirror, Lexical, Quill)
    el.focus();
    const sel = window.getSelection();
    const range = document.createRange();
    range.selectNodeContents(el);
    sel.removeAllRanges();
    sel.addRange(range);
    document.execCommand('insertText', false, value);
  }

  async function protectComposer(el) {
    if (!settings.enabled || !el) return 0;
    const raw = readComposer(el);
    if (!raw || !raw.trim()) return 0;

    const result = engine.maskText(raw, {
      categories: settings.categories,
      customTerms: settings.customTerms,
      existingMapping: mapping,
    });
    if (result.count <= 0) return 0;

    mapping = result.mapping;
    saveSessionMap();
    writeComposer(el, result.text);
    showToast(`AI Privacy Guard · Masked ${result.count} sensitive item${result.count === 1 ? '' : 's'} locally`);

    try {
      await chrome.runtime.sendMessage({ type: 'MASKED_EVENT', count: result.count });
    } catch (_) {
      /* ignore if SW inactive */
    }
    return result.count;
  }

  // Intercept Enter key before the AI web app submits the prompt
  document.addEventListener(
    'keydown',
    (e) => {
      if (e.key !== 'Enter' || e.shiftKey || e.isComposing || e.ctrlKey || e.altKey || e.metaKey) return;
      const el = findActiveComposer();
      if (!el) return;
      if (document.activeElement !== el && !el.contains(document.activeElement)) return;
      void protectComposer(el);
    },
    true
  );

  // Intercept clicks on Send / Submit buttons
  document.addEventListener(
    'pointerdown',
    (e) => {
      const btn = e.target && e.target.closest ? e.target.closest('button') : null;
      if (!btn) return;
      const label = (
        btn.getAttribute('aria-label') ||
        btn.getAttribute('data-testid') ||
        btn.textContent ||
        ''
      ).toLowerCase();
      if (/send|submit|ask/.test(label)) {
        const el = findActiveComposer();
        if (el) void protectComposer(el);
      }
    },
    true
  );

  // Restore masked placeholders locally inside assistant responses (batched via rAF)
  let restoreScheduled = false;
  function scheduleRestore() {
    if (restoreScheduled || !Object.keys(mapping).length) return;
    restoreScheduled = true;
    requestAnimationFrame(() => {
      restoreScheduled = false;
      const keys = Object.keys(mapping);
      if (!keys.length) return;

      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, {
        acceptNode(node) {
          const parent = node.parentElement;
          if (!parent) return NodeFilter.FILTER_REJECT;
          if (parent.closest('textarea, [contenteditable="true"], #ai-privacy-guard-toast')) {
            return NodeFilter.FILTER_REJECT;
          }
          const txt = node.nodeValue || '';
          if (!txt.includes('[')) return NodeFilter.FILTER_REJECT;
          return keys.some((k) => txt.includes(k)) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT;
        },
      });

      const batch = [];
      let n;
      while ((n = walker.nextNode()) && batch.length < 40) batch.push(n);
      for (const textNode of batch) {
        textNode.nodeValue = engine.unmaskText(textNode.nodeValue, mapping);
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
    loadSessionMap();
    await loadSettings();
    observer.observe(document.body, { childList: true, subtree: true, characterData: true });
    scheduleRestore();
  })();
})();
