/**
 * AI Privacy Guard — Local-only PII & secret masking/unmasking engine.
 * Single-pass span-based matcher: zero nested placeholder corruption,
 * case-insensitive deduplication, collision-free numbering, and single-pass unmasking.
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

  const PLACEHOLDER_RE = /\[([A-Z]+)_(\d+)\]/g;
  const DIGIT_MAP = {
    '۰': '0', '۱': '1', '۲': '2', '۳': '3', '۴': '4',
    '۵': '5', '۶': '6', '۷': '7', '۸': '8', '۹': '9',
    '٠': '0', '١': '1', '٢': '2', '٣': '3', '٤': '4',
    '٥': '5', '٦': '6', '٧': '7', '٨': '8', '٩': '9',
  };

  function normalizeDigits(str) {
    return str.replace(/[۰-۹٠-٩]/g, (ch) => DIGIT_MAP[ch] || ch);
  }

  function escapeRegex(value) {
    return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  function luhnValid(raw) {
    const digits = normalizeDigits(raw).replace(/\D/g, '');
    if (digits.length < 13 || digits.length > 19) return false;
    // Reject all-zero or single repeated digit (passes Luhn falsely)
    if (/^(\d)\1+$/.test(digits)) return false;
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
  }

  // Priority: higher number wins on overlapping spans.
  const BUILTIN_RULES = [
    {
      category: 'apiKeys',
      prefix: 'KEY',
      priority: 100,
      regex: /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z0-9 ]*PRIVATE KEY-----/g,
    },
    {
      category: 'apiKeys',
      prefix: 'KEY',
      priority: 95,
      regex:
        /\b(?:(?:sk|rk)[-_](?:proj|ant|live|test)?[-_]?[A-Za-z0-9_-]{16,}|gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{22,}|(?:AKIA|ASIA)[0-9A-Z]{16}|AIza[0-9A-Za-z_-]{30,}|xox[baprs]-[0-9A-Za-z-]{10,}|glpat-[A-Za-z0-9_-]{20,}|eyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}|[Bb][Ee][Aa][Rr][Ee][Rr][ \t]+[A-Za-z0-9._~+/=-]{20,})\b/g,
    },
    {
      category: 'cards',
      prefix: 'CARD',
      priority: 90,
      // Horizontal spaces / hyphens / NBSP only (never newlines), no adjacent word chars
      regex: /(?<![\w])(?:[0-9۰-۹٠-٩](?:[ \t\u00A0-]?)){13,19}(?![\w])/g,
      validate: (match) => {
        const cleaned = match.trim();
        // Require realistic grouping or 13-19 contiguous digits; avoid matching phone-like strings starting with +
        if (cleaned.startsWith('+')) return false;
        const digits = normalizeDigits(cleaned).replace(/\D/g, '');
        if (digits.length < 13 || digits.length > 19) return false;
        return luhnValid(cleaned);
      },
    },
    {
      category: 'emails',
      prefix: 'EMAIL',
      priority: 85,
      regex: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g,
    },
    {
      category: 'ips',
      prefix: 'IP',
      priority: 75,
      // IPv4 rejecting chained octets like 1.2.3.4.5
      regex:
        /(?<![\d.])(?:(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\.){3}(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(?![\d.])/g,
    },
    {
      category: 'ips',
      prefix: 'IP',
      priority: 74,
      // Full & compressed IPv6 (must contain at least 2 colons and not match plain words)
      regex:
        /(?<![A-Fa-f0-9:])(?:[A-Fa-f0-9]{1,4}:){2,7}[A-Fa-f0-9]{1,4}(?![A-Fa-f0-9:])|(?<![A-Fa-f0-9:])(?:[A-Fa-f0-9]{1,4}:){1,6}:[A-Fa-f0-9]{1,4}(?![A-Fa-f0-9:])/g,
    },
    {
      category: 'phones',
      prefix: 'PHONE',
      priority: 60,
      // International / local phones on a single line (no \n); avoids plain 10-digit timestamps
      regex:
        /(?<![\w+])(?:\+[0-9۰-۹٠-٩]{1,3}[ \t.-]?)(?:\(?[0-9۰-۹٠-٩]{1,4}\)?[ \t.-]?)[0-9۰-۹٠-٩]{2,4}[ \t.-]?[0-9۰-۹٠-٩]{3,4}(?:[ \t.-]?[0-9۰-۹٠-٩]{2,4})?(?!\w)|(?<!\w)\(?[0-9۰-۹٠-٩]{3}\)[ \t.-]?[0-9۰-۹٠-٩]{3}[ \t.-]?[0-9۰-۹٠-٩]{4}(?!\w)|(?<!\w)[0-9۰-۹٠-٩]{3}[ \t.-][0-9۰-۹٠-٩]{3}[ \t.-][0-9۰-۹٠-٩]{4}(?!\w)/g,
      validate: (match) => {
        const digits = normalizeDigits(match).replace(/\D/g, '');
        return digits.length >= 10 && digits.length <= 15;
      },
    },
  ];

  function isValidMapping(obj) {
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return false;
    for (const [k, v] of Object.entries(obj)) {
      if (!/^\[[A-Z]+_\d+\]$/.test(k) || typeof v !== 'string') return false;
    }
    return true;
  }

  /**
   * Mask sensitive tokens in `text` using reversible placeholders like [EMAIL_1].
   * Uses single-pass span resolution so custom terms never corrupt built-in matches or placeholders.
   */
  function maskText(text, options = {}) {
    const existing = isValidMapping(options.existingMapping) ? options.existingMapping : {};
    if (typeof text !== 'string' || !text.length) {
      return { text: text || '', count: 0, mapping: { ...existing }, hits: {} };
    }

    const categories = { ...DEFAULT_CATEGORIES, ...(options.categories || {}) };
    const customTerms = Array.isArray(options.customTerms)
      ? options.customTerms.map((t) => String(t).trim()).filter((t) => t.length >= 2)
      : [];

    const mapping = { ...existing }; // placeholder -> original
    const reverseExact = Object.create(null);
    const reverseLower = Object.create(null); // for case-insensitive custom SECRET reuse
    const counters = Object.create(null);
    const reservedTokens = new Set(Object.keys(mapping));

    for (const [placeholder, original] of Object.entries(mapping)) {
      reverseExact[original] = placeholder;
      if (placeholder.startsWith('[SECRET_')) {
        reverseLower[original.toLowerCase()] = placeholder;
      }
      const m = /^\[([A-Z]+)_(\d+)\]$/.exec(placeholder);
      if (m) {
        counters[m[1]] = Math.max(counters[m[1]] || 0, Number(m[2]));
      }
    }

    // Reserve any literal [PREFIX_N] already present in input so we never collide
    const protectedSpans = [];
    for (const m of text.matchAll(PLACEHOLDER_RE)) {
      reservedTokens.add(m[0]);
      protectedSpans.push({ start: m.index, end: m.index + m[0].length });
    }

    const candidates = [];

    // 1. Collect built-in spans
    for (const rule of BUILTIN_RULES) {
      if (!categories[rule.category]) continue;
      rule.regex.lastIndex = 0;
      let match;
      while ((match = rule.regex.exec(text)) !== null) {
        const raw = match[0];
        const trimmedStart = match.index + (raw.length - raw.trimStart().length);
        const value = raw.trim();
        const trimmedEnd = trimmedStart + value.length;
        if (!value) continue;
        if (rule.validate && !rule.validate(value)) continue;
        candidates.push({
          start: trimmedStart,
          end: trimmedEnd,
          value,
          prefix: rule.prefix,
          priority: rule.priority,
          caseInsensitive: false,
        });
      }
    }

    // 2. Collect custom term spans (lower priority than high-risk built-in tokens)
    if (categories.custom && customTerms.length > 0) {
      for (const term of customTerms) {
        const re = new RegExp(escapeRegex(term), 'gi');
        let match;
        while ((match = re.exec(text)) !== null) {
          if (!match[0]) {
            re.lastIndex += 1;
            continue;
          }
          candidates.push({
            start: match.index,
            end: match.index + match[0].length,
            value: match[0],
            prefix: 'SECRET',
            priority: 50,
            caseInsensitive: true,
          });
        }
      }
    }

    // Sort by highest priority, then longest match, then earliest start
    candidates.sort((a, b) => {
      if (b.priority !== a.priority) return b.priority - a.priority;
      const lenDiff = (b.end - b.start) - (a.end - a.start);
      if (lenDiff !== 0) return lenDiff;
      return a.start - b.start;
    });

    const chosen = [];
    function overlaps(span, list) {
      return list.some((s) => span.start < s.end && span.end > s.start);
    }

    for (const c of candidates) {
      if (overlaps(c, protectedSpans) || overlaps(c, chosen)) continue;
      chosen.push(c);
    }

    if (!chosen.length) {
      return { text, count: 0, mapping, hits: {} };
    }

    chosen.sort((a, b) => a.start - b.start);

    let count = 0;
    const hits = {};

    function getPlaceholder(prefix, original, caseInsensitive) {
      if (caseInsensitive) {
        const key = original.toLowerCase();
        if (reverseLower[key]) return reverseLower[key];
      } else if (reverseExact[original]) {
        return reverseExact[original];
      }
      let next = (counters[prefix] || 0) + 1;
      let token = `[${prefix}_${next}]`;
      while (reservedTokens.has(token)) {
        next += 1;
        token = `[${prefix}_${next}]`;
      }
      counters[prefix] = next;
      reservedTokens.add(token);
      mapping[token] = original;
      if (caseInsensitive) reverseLower[original.toLowerCase()] = token;
      else reverseExact[original] = token;
      count += 1;
      hits[prefix] = (hits[prefix] || 0) + 1;
      return token;
    }

    let out = '';
    let cursor = 0;
    for (const span of chosen) {
      out += text.slice(cursor, span.start);
      out += getPlaceholder(span.prefix, span.value, span.caseInsensitive);
      cursor = span.end;
    }
    out += text.slice(cursor);

    return { text: out, count, mapping, hits };
  }

  /**
   * Restore placeholders in a single pass so values containing other placeholders never chain or loop.
   */
  function unmaskText(text, mapping = {}) {
    if (typeof text !== 'string' || !text.length) return text || '';
    if (!isValidMapping(mapping)) return text;
    const keys = Object.keys(mapping);
    if (!keys.length) return text;
    return text.replace(PLACEHOLDER_RE, (tok) =>
      Object.prototype.hasOwnProperty.call(mapping, tok) ? mapping[tok] : tok
    );
  }

  return { DEFAULT_CATEGORIES, isValidMapping, maskText, unmaskText };
});
