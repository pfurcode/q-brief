# Q Brief

**Queue Tracker for Jira Cloud and Jira Service Management (JSM).**

A Chrome extension (Manifest V3) for Jira Cloud and JSM. Monitor JQL filters and service desk queues from your toolbar popup, jump to tickets from the Chrome address bar (`q `) or right-click menu, log work, get badge counts and optional desktop alerts during work hours, and post comments without leaving your current tab.

![Q Brief split-pane toolbar popup](store-assets/screenshot-1-popup.png)

> **Disclaimer:** Q Brief is an independent third-party extension and is **not** affiliated with, endorsed by, or sponsored by Atlassian Pty Ltd or its affiliates. Jira and Jira Service Management are trademarks of Atlassian.

---

## Key Features

- **Split-Pane Toolbar Popup:** View your queues on the left and full issue details on the right without leaving your current tab.
- **JQL Filters & JSM Queues:** Track custom JQL queries, imported favourite Jira filters, and native JSM service desk queues with SLA timers.
- **Safe JSM Commenting:** Post, edit, and delete comments with formatting tools and `@mentions`. JSM comments default to **Internal note**, with an explicit toggle to switch to **Reply to customer**.
- **Worklogs & Time Tracking:** Log, edit, and delete Jira worklogs with duration presets and remaining-estimate controls.
- **Fast Triage Actions:** Transition statuses (including required screen fields), assign or reassign tickets, update priority, labels, and custom fields (including JSM Assets), and preview image attachments in a lightbox.
- **Omnibox & Right-Click Shortcuts:** Type `q ` in the Chrome address bar to search cached tickets or open an issue key. Right-click any Jira key on a webpage to open it in Jira, or right-click the Q Brief toolbar icon to refresh or jump to your top queues.
- **Work-Hours Scheduling:** Pause background polling and optional desktop alerts outside your working days and hours.
- **10 Languages & Themes:** Localized in English, German, French, Spanish, Italian, Japanese, Korean, Portuguese (Brazil), Polish, and Chinese (Simplified) with Light, Dark, and Auto themes.

---

## Screenshots

| Worklogs & Time Tracking | Safe JSM Commenting |
| --- | --- |
| ![Log work and track time](store-assets/screenshot-2-detail-images.png) | ![JSM Internal note default](store-assets/screenshot-3-jsm-comment.png) |

| Settings & Work Hours | Dark Mode |
| --- | --- |
| ![Settings and preferences](store-assets/screenshot-4-options.png) | ![Dark theme popup](store-assets/screenshot-5-dark-mode.png) |

---

## Privacy Guarantee

Q Brief runs with **zero external servers and zero telemetry**:

- No analytics, tracking pixels, or crash-reporting services.
- No developer-hosted backend or proxy.
- All requests go directly from your browser to your configured `https://*.atlassian.net` site using your active Chrome Jira session (or an optional Personal API Token).
- Settings and queue lists sync via `chrome.storage.sync`. Cached issue snapshots and optional API tokens stay strictly in `chrome.storage.local` on your device.

See [PRIVACY.md](./PRIVACY.md) for full details.

---

## Tech Stack

- **Manifest V3** Chrome Extension (`storage`, `alarms`, `contextMenus`, optional `notifications`, host scope `https://*.atlassian.net/*`)
- **React 18** + **TypeScript** + **Vite**
- **Tailwind CSS** + **@atlaskit/tokens** + **lucide-react**
- **Vitest** (unit tests) + **Playwright** (E2E tests with local mock Jira Cloud & JSM server)
- **ESLint** + **Prettier**

---

## Local Development

### Prerequisites

- Node.js 20+ and npm
- Google Chrome 116+ (or a Chromium-based browser with Manifest V3 support)

### Commands

```bash
# Install dependencies
npm install

# Run unit tests
npm run test

# Run Playwright E2E tests
npm run test:e2e

# Type-check and lint
npm run typecheck
npm run lint

# Build production extension bundle into dist/
npm run build

# Package upload-ready Chrome Web Store zip
npm run zip
```

### Load Unpacked in Chrome

1. Run `npm run build` to create the `dist/` directory.
2. Open `chrome://extensions` in Chrome.
3. Enable **Developer mode** in the top-right corner.
4. Click **Load unpacked** and select the `dist/` folder.
5. Click the Q Brief toolbar icon to connect your `*.atlassian.net` site.

---

## Documentation

- [PRIVACY.md](./PRIVACY.md): Privacy policy and permission disclosures
- [GUIDELINES.md](./GUIDELINES.md): Architecture, Manifest V3 rules, security/JSM safety, and contribution workflow
- [CHROMEWEBSTORE.md](./CHROMEWEBSTORE.md): Chrome Web Store listing copy and release checklist
- [THIRD_PARTY_LICENSES.md](./THIRD_PARTY_LICENSES.md): Third-party dependency attributions

---

## License

Q Brief is open-source software licensed under the [MIT License](./LICENSE).
See [THIRD_PARTY_LICENSES.md](./THIRD_PARTY_LICENSES.md) for third-party attributions.

---

*Note: This software was created with the help of AI tools.*
