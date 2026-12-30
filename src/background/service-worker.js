/**
 * AI Privacy Guard — Background service worker (ephemeral-safe, MV3).
 * No mutable global state: reads/writes chrome.storage.local on every event.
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
  sessionMasked: 0,
};

async function updateBadge(count, enabled) {
  if (!enabled) {
    await chrome.action.setBadgeText({ text: 'OFF' });
    await chrome.action.setBadgeBackgroundColor({ color: '#525252' });
    return;
  }
  const text = count > 0 ? (count > 99 ? '99+' : String(count)) : '';
  await chrome.action.setBadgeText({ text });
  await chrome.action.setBadgeBackgroundColor({ color: '#0A0A0A' });
}

chrome.runtime.onInstalled.addListener(async () => {
  const existing = await chrome.storage.local.get(Object.keys(DEFAULT_SETTINGS));
  const next = { ...DEFAULT_SETTINGS, ...existing };
  await chrome.storage.local.set(next);
  await updateBadge(next.totalMasked || 0, next.enabled);
});

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (!message || !message.type) return false;

  (async () => {
    try {
      if (message.type === 'MASKED_EVENT') {
        const added = Number(message.count) || 0;
        const data = await chrome.storage.local.get(['enabled', 'totalMasked', 'sessionMasked']);
        const totalMasked = (data.totalMasked || 0) + added;
        const sessionMasked = (data.sessionMasked || 0) + added;
        await chrome.storage.local.set({ totalMasked, sessionMasked });
        await updateBadge(totalMasked, data.enabled !== false);
        sendResponse({ ok: true, totalMasked, sessionMasked });
        return;
      }

      if (message.type === 'SYNC_BADGE') {
        const data = await chrome.storage.local.get(['enabled', 'totalMasked']);
        await updateBadge(data.totalMasked || 0, data.enabled !== false);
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
