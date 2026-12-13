# Privacy Policy: Q Brief

> Effective Date: 2026-12-13

Q Brief is a client-only Chrome extension for viewing and triaging Jira Cloud and Jira Service Management (JSM) queues. Your privacy is a core design principle: **Q Brief has no external servers, no analytics, and no tracking.**

## 1. Data We Do Not Collect

Q Brief does **not**:
- Collect, store, or transmit personal data to any developer-operated server.
- Use analytics, telemetry, crash-reporting services, advertising SDKs, or tracking pixels.
- Sell, rent, or share any user data with third parties.

## 2. How Q Brief Handles Your Data

### Direct Communication with Atlassian Cloud
All network requests made by Q Brief go **directly from your browser to your configured `https://*.atlassian.net` Jira Cloud site(s)** using either:
- Your existing authenticated Chrome browser session (`credentials: 'include'`), or
- An optional Personal API Token (email + Atlassian API token) if you explicitly choose API Token fallback in Settings.

Q Brief also uses its `https://*.atlassian.net/*` host permission to detect already-open Jira Cloud tabs for one-click site setup. It never reads or accesses tabs outside `*.atlassian.net`.

### Browser Storage (`chrome.storage.sync` vs. `chrome.storage.local`)
- **Synced Preferences (`chrome.storage.sync`):** Your Jira Cloud site URL, configured JQL/JSM queues, Spaces filters, polling interval, work-hours schedule, notification preferences, theme, and language setting are stored in `chrome.storage.sync` so your setup stays consistent across your signed-in Chrome profiles via Google Chrome Sync.
- **Local-Only Data (`chrome.storage.local`):** Optional Personal API Token credentials, cached queue/issue snapshots, unread issue keys, and unsent comment drafts are stored **strictly locally on your device** in `chrome.storage.local` and are never synced or exported.

## 3. Permissions Used

- **`storage`**: Persists your preferences (`chrome.storage.sync`) and local cache/optional API token (`chrome.storage.local`).
- **`alarms`**: Runs periodic background queue refreshes during your configured work hours.
- **`contextMenus`**: Adds right-click quick actions on the Q Brief toolbar icon and lets you open highlighted Jira issue keys in Jira Cloud.
- **`notifications` (optional)**: Requested only if you opt in to desktop alerts in Settings.
- **`https://*.atlassian.net/*` (host permission)**: Connects directly to your Jira Cloud / JSM instance(s) to load queues, issue details, image previews, and submit user-initiated comments/transitions/assignments, as well as detect open Jira Cloud tabs during setup.

## 4. Data Retention & Removal

You can clear all Q Brief data at any time by disconnecting your site in Settings or uninstalling the extension from `chrome://extensions`, which removes all local and extension-managed storage.

## 5. Contact

If you have questions about this privacy policy, please open an issue at:
https://github.com/pfurcode/q-brief/issues
