/**
 * AI Privacy Guard — Local-only PII & secret masking/unmasking engine.
 * Works identically in browser content scripts and Node.js tests (zero dependencies).
 */
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  } else {
    root.AIPrivacyGuardEngine = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, () => {
  'use strict';

  const DEFAULT_CATEGORIES = {
    emails: true,
    phones: true,
    apiKeys: true,
    cards: true,
    ips: true,
    custom: true,
  };

  // Ordered from most-specific (API keys/secrets) to broader patterns (IP/phone)
  const RULES = [
    {
      category: 'apiKeys',
      prefix: 'KEY',
      regex:
        /\b(?:sk-(?:proj-|ant-|live-|test-)?[A-Za-z0-9_-]{16,}|gh[pousr]_[A-Za-z0-9]{20,}|AKIA[0-9A-Z]{16}|AIza[0-9A-Za-z_-]{30,}|xox[baprs]-[0-9A-Za-z-]{10,}|Bearer\s+[A-Za-z0-9._-]{20,})\b/g,
    },
    {
      category: 'cards',
      prefix: 'CARD',
      regex: /\b(?:\d[ -]*?){13,19}\b/g,
      validate: (match) => {
        const digits = match.replace(/\D/g, '');
        if (digits.length < 13 || digits.length > 19) return false;
        // Luhn checksum reduces false positives on timestamps/IDs
        let sum = 0;
        let alt = false;
        for (let i = digits.length - 1; i >= 0; i--) {
          let n = Number(digits[i]);
          if (alt) {
            n *= 2;
            if (n > 9) n -= 9;
          }
          sum += n;
          alt = !alt;
        }
        return sum % 10 === 0;
      },
    },
    {
      category: 'emails',
      prefix: 'EMAIL',
      regex: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g,
    },
    {
      category: 'ips',
      prefix: 'IP',
      regex: /\b(?:(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\.){3}(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\b/g,
    },
    {
      category: 'phones',
      prefix: 'PHONE',
      regex: /(?<!\w)(?:\+?\d{1,3}[\s.-]?)?(?:\(?\d{3}\)?[\s.-]?)\d{3}[\s.-]?\d{4}(?!\w)/g,
      validate: (match) => {
        const digits = match.replace(/\D/g, '');
        return digits.length >= 10 && digits.length <= 15;
      },
    },
  ];

  function escapeRegex(value) {
    return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  /**
   * Mask sensitive tokens in `text` using reversible placeholders like [EMAIL_1].
   * Reuses existing mapping entries so repeated values keep the same placeholder.
   */
  function maskText(text, options = {}) {
    if (typeof text !== 'string' || !text.length) {
      return { text: text || '', count: 0, mapping: { ...(options.existingMapping || {}) }, hits: {} };
    }

    const categories = { ...DEFAULT_CATEGORIES, ...(options.categories || {}) };
    const customTerms = Array.isArray(options.customTerms)
      ? options.customTerms.map((t) => String(t).trim()).filter((t) => t.length >= 2)
      : [];

    const mapping = { ...(options.existingMapping || {}) }; // placeholder -> original
    const reverse = Object.create(null); // original -> placeholder
    const counters = Object.create(null);

    for (const [placeholder, original] of Object.entries(mapping)) {
      reverse[original] = placeholder;
      const m = /^\[([A-Z]+)_(\d+)\]$/.exec(placeholder);
      if (m) {
        counters[m[1]] = Math.max(counters[m[1]] || 0, Number(m[2]));
      }
    }

    let count = 0;
    const hits = {};

    function getPlaceholder(prefix, original) {
      if (reverse[original]) return reverse[original];
      const next = (counters[prefix] || 0) + 1;
      counters[prefix] = next;
      const token = `[${prefix}_${next}]`;
      mapping[token] = original;
      reverse[original] = token;
      count += 1;
      hits[prefix] = (hits[prefix] || 0) + 1;
      return token;
    }

    let result = text;

    // 1. Custom user-defined words/secrets first (exact case-insensitive match)
    if (categories.custom && customTerms.length > 0) {
      const sorted = [...customTerms].sort((a, b) => b.length - a.length);
      for (const term of sorted) {
        const re = new RegExp(escapeRegex(term), 'gi');
        result = result.replace(re, (match) => {
          if (/^\[[A-Z]+_\d+\]$/.test(match)) return match;
          return getPlaceholder('SECRET', match);
        });
      }
    }

    // 2. Built-in high-precision detectors
    for (const rule of RULES) {
      if (!categories[rule.category]) continue;
      result = result.replace(rule.regex, (match) => {
        if (rule.validate && !rule.validate(match)) return match;
        return getPlaceholder(rule.prefix, match);
      });
    }

    return { text: result, count, mapping, hits };
  }

  /**
   * Restore placeholders in an AI response back to their original local values.
   */
  function unmaskText(text, mapping = {}) {
    if (typeof text !== 'string' || !text.length) return text || '';
    const keys = Object.keys(mapping);
    if (!keys.length) return text;
    let out = text;
    for (const placeholder of keys) {
      out = out.split(placeholder).join(mapping[placeholder]);
    }
    return out;
  }

  return { DEFAULT_CATEGORIES, maskText, unmaskText };
});
