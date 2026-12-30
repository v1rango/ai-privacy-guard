# Chrome Web Store Listing — AI Privacy Guard

Last Updated: 2026-12-30

## Listing Metadata
- **Name:** AI Privacy Guard
- **Version:** `0.1.1`
- **Category:** Productivity / Privacy & Security
- **Short Description:** Local-only privacy shield that masks emails, phones, cards, API keys, and custom secrets before prompts leave your browser.

## Detailed Description
AI Privacy Guard protects your personal and sensitive data while using web-based personal AI assistants including ChatGPT (and Dots), Meta Muse, Claude, and Gemini.

Before you send a prompt, AI Privacy Guard scans the message directly on your device and replaces sensitive items (email addresses, phone numbers, Luhn-verified card numbers, IP addresses, API keys/tokens, and custom words you define) with reversible placeholders such as `[EMAIL_1]` or `[KEY_1]`. When the assistant responds, those placeholders are automatically restored back to their original values locally on your screen.

- 100% local processing — no external servers, no accounts, no analytics
- Works automatically on supported AI assistant web apps
- Customizable protection categories and custom secret terms
- Clean black-and-white popup with live masking counter and one-click pause

## Permissions Justification
- **`storage`**: Stores your local preferences (enabled state, selected categories, custom masked terms, and local counter) on your device. No data leaves your browser.
- **`content_scripts.matches` (`chatgpt.com`, `chat.openai.com`, `muse.ai`, `www.meta.ai`, `claude.ai`, `gemini.google.com`)**: Required strictly to detect and mask sensitive text inside the prompt box before submission and restore placeholders in replies on those supported AI assistant websites. No broad `host_permissions` requested.

## Privacy & Data Use
- Does NOT collect, transmit, sell, or share any user data.
- All masking/unmasking runs locally inside the browser.
- Placeholder maps stay strictly in isolated-world memory (never `window.sessionStorage`) and are never uploaded.

## Version History
- **`0.1.1` (2026-12-30)**: Security hardening — isolated-world memory map (removed `sessionStorage`), fail-closed composer replacement, single-pass span engine, expanded secret detection, serialized counter, dropped extra `host_permissions`.
- **`0.1.0` (2026-12-30)**: Initial MV3 release with email, API key, phone, Luhn card, IP, and custom term masking plus local reply restoration.
