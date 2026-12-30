# Changelog

## 0.1.1 — 2026-12-30
- Removed `window.sessionStorage` storage; placeholder map now lives exclusively in isolated-world memory.
- Fail-closed editor replacement with `Ctrl/Cmd+Enter`, `submit`, and precise send-button interception.
- Rewrote `engine.js` with single-pass span resolution, case-insensitive deduplication, collision-free placeholders, and expanded secret/IPv6/international phone detectors.
- Serialized counter updates in service worker, added startup badge sync, dropped unused `host_permissions`, and improved popup WCAG contrast + `custom` category toggle.

## 0.1.0 — 2026-12-30
- Initial Manifest V3 release of **AI Privacy Guard**.
- Added local reversible masking engine (`src/core/engine.js`) covering API keys/tokens, emails, phone numbers, Luhn-verified card numbers, IP addresses, and custom user terms.
- Added content script supporting ChatGPT / GPT Dots, Meta Muse, Claude, and Gemini with local response restoration and toast feedback.
- Added minimal black-and-white popup UI with live stats, category toggles, and custom secret list.
- Added unit tests (`tests/engine.test.mjs`), exact-dimension PNG icons, preview screenshot, and `CHROMEWEBSTORE.md`.
