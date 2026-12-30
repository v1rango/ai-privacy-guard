<div align="center">

# AI Privacy Guard

**A minimal, local-only Chrome extension that masks sensitive data before your prompts reach GPT Dots, Meta Muse, Claude, or Gemini — and restores them locally in replies.**

Manifest V3 · Zero cloud · Zero telemetry · MIT

<p>
  <img alt="Version" src="https://img.shields.io/badge/version-0.1.1-0a0a0a?style=flat-square" />
  <img alt="Manifest" src="https://img.shields.io/badge/Chrome%20Extension-MV3-0a0a0a?style=flat-square" />
  <img alt="Privacy" src="https://img.shields.io/badge/telemetry-none-0a0a0a?style=flat-square" />
  <img alt="License" src="https://img.shields.io/badge/license-MIT-0a0a0a?style=flat-square" />
</p>

<img src="assets/preview.png" alt="AI Privacy Guard popup UI" width="320" />

</div>

---

## Why `ai-privacy-guard`?

Personal AI assistants like **GPT Dots** and **Meta Muse** are always on and deeply integrated with your daily life — emails, calendars, chats, and cloud VMs. That makes it easy to accidentally paste an API key, phone number, card number, or client email into a prompt.

**AI Privacy Guard** sits quietly inside your browser and protects you *before* the message is sent:

```
You type:   "Email alice@example.com with key sk-proj-abc123..."
Sent out:   "Email [EMAIL_1] with key [KEY_1]..."
You see:    "Email alice@example.com with key sk-proj-abc123..."  (restored locally)
```

---

## Supported Apps

- **ChatGPT / GPT Dots** (`chatgpt.com`, `chat.openai.com`)
- **Meta Muse / Meta AI** (`muse.ai`, `www.meta.ai`)
- **Claude** (`claude.ai`)
- **Gemini** (`gemini.google.com`)

## What It Protects

| Category | Example | Placeholder |
| :--- | :--- | :--- |
| **API Keys & Tokens** | `sk-proj-...`, `ghp_...`, `AKIA...`, `AIza...`, `Bearer ...` | `[KEY_1]` |
| **Emails** | `alice@example.com` | `[EMAIL_1]` |
| **Credit Cards** | Luhn-verified 13–19 digit card numbers | `[CARD_1]` |
| **Phone Numbers** | `+1-415-555-0199` | `[PHONE_1]` |
| **IP Addresses** | `192.168.1.42` | `[IP_1]` |
| **Custom Secrets** | Any project name, client name, or token you add | `[SECRET_1]` |

---

## Install Locally (Chrome / Edge / Brave)

1. Clone this repository:
   ```bash
   git clone https://github.com/v1rango/ai-privacy-guard.git
   ```
2. Open `chrome://extensions` in your browser.
3. Enable **Developer mode** (top-right toggle).
4. Click **Load unpacked** and select the `ai-privacy-guard` folder.

---

## Run Tests

Zero dependencies — uses Node's built-in test runner:

```bash
node --test tests/engine.test.mjs
```

---

## Privacy Guarantee

- **No servers, no accounts, no analytics.**
- **Minimal permissions only:** `storage` (no `<all_urls>`, no extra `host_permissions`).
- **Isolated-world placeholder map:** stored strictly in extension isolated-world memory (never `window.sessionStorage`), unreachable by host page scripts or XSS, and cleared on SPA navigation.
- See [CHROMEWEBSTORE.md](CHROMEWEBSTORE.md) for the full permissions justification and privacy disclosure.

---

## Related Projects by `v1rango`

- **[CapWatch](https://github.com/v1rango/capwatch)** — Minimal corner bar displaying live 5-hour & weekly quotas of installed coding agents.
- **[relay-team](https://github.com/v1rango/relay-team)** — Agent Skill for orchestrating subagent teams with model/effort routing.
- **[baton-skill](https://github.com/v1rango/baton-skill)** — Session handoff & continuity skill for coding agents.

## License

[MIT](LICENSE)
