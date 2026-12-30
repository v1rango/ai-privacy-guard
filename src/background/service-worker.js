/**
 * AI Privacy Guard — Background service worker (ephemeral-safe, MV3).
 * Serializes counter writes, validates numeric payloads, and restores badge on startup.
 */
'use strict';

const DEFAULT_SETTINGS = {
  enabled: true,
  categories: {
    emails: true,
    phones: true,
    apiKeys: true,
    cards: true,
    ips: true,
    custom: true,
  },
  customTerms: [],
  totalMasked: 0,
};

let counterChain = Promise.resolve();

async function updateBadge(count, enabled) {
  if (!enabled) {
    await chrome.action.setBadgeText({ text: 'OFF' });
    await chrome.action.setBadgeBackgroundColor({ color: '#525252' });
    return;
  }
  const safe = Number.isFinite(count) && count > 0 ? Math.floor(count) : 0;
  const text = safe > 0 ? (safe > 99 ? '99+' : String(safe)) : '';
  await chrome.action.setBadgeText({ text });
  await chrome.action.setBadgeBackgroundColor({ color: '#0A0A0A' });
}

async function syncBadgeFromStorage() {
  const data = await chrome.storage.local.get(['enabled', 'totalMasked']);
  await updateBadge(data.totalMasked || 0, data.enabled !== false);
}

chrome.runtime.onInstalled.addListener(async () => {
  const existing = await chrome.storage.local.get(Object.keys(DEFAULT_SETTINGS));
  const next = {
    ...DEFAULT_SETTINGS,
    ...existing,
    categories: {
      ...DEFAULT_SETTINGS.categories,
      ...(existing.categories && typeof existing.categories === 'object' ? existing.categories : {}),
    },
    customTerms: Array.isArray(existing.customTerms) ? existing.customTerms : [],
    totalMasked: Number.isSafeInteger(existing.totalMasked) && existing.totalMasked >= 0 ? existing.totalMasked : 0,
  };
  await chrome.storage.local.set(next);
  await updateBadge(next.totalMasked, next.enabled);
});

chrome.runtime.onStartup.addListener(async () => {
  await syncBadgeFromStorage();
});

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (!message || !message.type) return false;

  (async () => {
    try {
      if (message.type === 'MASKED_EVENT') {
        const added = Number(message.count);
        if (!Number.isSafeInteger(added) || added <= 0 || added > 10000) {
          sendResponse({ ok: false, error: 'invalid_count' });
          return;
        }
        const result = await new Promise((resolve, reject) => {
          counterChain = counterChain
            .then(async () => {
              const data = await chrome.storage.local.get(['enabled', 'totalMasked']);
              const prev = Number.isSafeInteger(data.totalMasked) && data.totalMasked >= 0 ? data.totalMasked : 0;
              const totalMasked = prev + added;
              await chrome.storage.local.set({ totalMasked });
              await updateBadge(totalMasked, data.enabled !== false);
              resolve(totalMasked);
            })
            .catch(reject);
        });
        sendResponse({ ok: true, totalMasked: result });
        return;
      }

      if (message.type === 'SYNC_BADGE') {
        await syncBadgeFromStorage();
        sendResponse({ ok: true });
        return;
      }

      sendResponse({ ok: false });
    } catch (err) {
      sendResponse({ ok: false, error: String(err) });
    }
  })();

  return true;
});
