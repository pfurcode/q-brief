# Chrome Web Store Listing: Q Brief

> Last Updated: 2026-12-14

## Store Listing

**Extension Name** [REQUIRED]
Q Brief: Queue Tracker for Jira Cloud

**Short Description** [REQUIRED]
Track Jira Cloud filters & JSM queues from your toolbar with live badge counts, image previews, safe commenting, and work-hours alerts.

**Detailed Description** [REQUIRED]
Q Brief keeps your Jira Cloud issues and Jira Service Management (JSM) queues one click away in a fast, two-column toolbar popup.

Key features:
- Monitor custom JQL filters, imported Jira favourite filters, and native JSM service desk queues with live toolbar badge counts
- Triage issues in a split-pane popup without leaving your current tab: filter by Spaces, search or jump by key, and sort by updated date, priority, created date, or key
- Jump to tickets from anywhere in Chrome: type `q ` in the address bar to search cached issues or open a key directly, right-click any highlighted Jira key on any webpage to open it in Jira, or right-click the toolbar icon to refresh or jump to your top queues
- Inspect full issue details, formatted descriptions, JSM SLA timers, related issues, and inline image attachment previews with a full-size lightbox
- Post, edit, and delete comments with formatting tools and @mentions. JSM comments default to Internal note, with an explicit toggle to reply to customers
- Transition statuses (including required screen fields), assign or reassign tickets, update priority or labels, and log, edit, or delete worklogs with time tracking
- Act on JSM approvals right from a prominent top banner, watch or unwatch issues, manage JSM request participants, edit due dates, inspect JSM request types, upload attachments, and browse full queues with sticky pagination
- Schedule quiet hours so background polling and optional desktop alerts run only during your working days and hours
- Available in 10 languages (English, German, French, Spanish, Italian, Japanese, Korean, Portuguese (Brazil), Polish, and Chinese (Simplified)) with Light, Dark, and Auto themes

How to use Q Brief:
1. Sign in to your Jira Cloud site (*.atlassian.net) in Chrome.
2. Click the Q Brief icon in your toolbar. It detects open Jira Cloud tabs for one-click setup, or you can configure a site in Settings.
3. Pick your JSM queues, import favourite Jira filters, or enter custom JQL queries.
4. Choose your preferred refresh interval, work-hours schedule, language, theme, and optional desktop notifications.
5. Click the Q Brief icon anytime to glance at your queues, preview attached images, and triage tickets without switching tabs.

Privacy and permissions:
Q Brief has no external servers, no analytics, and no tracking. Your browser connects directly to your Atlassian Cloud site using your existing signed-in session (or an optional Personal API Token stored strictly locally). Your queue configuration and preferences sync across your Chrome profiles via Chrome Sync, while cached issue snapshots and optional API tokens stay strictly on your device.
Q Brief is an independent third-party extension and is not affiliated with, endorsed by, or sponsored by Atlassian.

Support and feedback:
Found a bug or have a feature suggestion? Open an issue or browse the open-source code on GitHub.

**Category** [REQUIRED]
Productivity

**Single Purpose** [REQUIRED]
Monitors user-configured Jira Cloud JQL filters and Jira Service Management queues and allows viewing, previewing image attachments, and triaging matching issues from the browser toolbar popup.

**Primary Language** [REQUIRED]
English (localized in `en`, `de`, `fr`, `es`, `it`, `ja`, `ko`, `pt_BR`, `pl`, `zh_CN`)

## Graphics & Assets

| Asset | Dimensions | Status | Filename |
|-------|-----------|--------|----------|
| Store Icon [REQUIRED] | 128×128 PNG | ✅ Created | `public/icons/icon-128.png` |
| Screenshot 1 [REQUIRED] | 1280×800 | ✅ Created | `store-assets/screenshot-1-popup.png` |
| Screenshot 2 [RECOMMENDED] | 1280×800 | ✅ Created | `store-assets/screenshot-2-detail-images.png` |
| Screenshot 3 [RECOMMENDED] | 1280×800 | ✅ Created | `store-assets/screenshot-3-jsm-comment.png` |
| Screenshot 4 | 1280×800 | ✅ Created | `store-assets/screenshot-4-options.png` |
| Screenshot 5 | 1280×800 | ✅ Created | `store-assets/screenshot-5-dark-mode.png` |
| Small Promo Tile [RECOMMENDED] | 440×280 | ✅ Created | `store-assets/promo-small-440x280.png` |
| Marquee Promo Tile | 1400×560 | ✅ Created | `store-assets/promo-marquee-1400x560.png` |

### Screenshot Notes
- **Screenshot 1 (Toolbar Popup Split View):** Show Q Brief's 800×600 split-pane popup with the queue rail on the left and issue detail on the right in Light theme.
- **Screenshot 2 (Inline Image Previews & Lightbox):** Show an issue with thumbnail image attachments and/or the full-size lightbox preview open.
- **Screenshot 3 (JSM Safe Commenting & Editor):** Highlight the comment composer on a JSM ticket showing the default **Internal note** state, the explicit toggle for **Reply to customer**, and inline comment editing.
- **Screenshot 4 (Settings & Work Hours):** Show the Options page with site configuration, Spaces, Display, Custom fields, and Preferences (language, theme, poll interval, and work hours).
- **Screenshot 5 (Dark Theme):** Show the split-pane popup in Dark theme for contrast and polish.

## Permissions Justification

| Permission | Type | Justification |
|------------|------|---------------|
| `storage` | permissions | Stores the user's configured Jira Cloud site URL, JQL/JSM queues, Spaces filters, work-hours schedule, language, and theme in `chrome.storage.sync`, and stores locally cached issue snapshots, comment drafts, and optional Personal API Token credentials strictly in `chrome.storage.local`. |
| `alarms` | permissions | Schedules periodic background refreshes (at a user-configured interval of at least 1 minute) during the user's configured work hours to keep toolbar badge counts and queue lists up to date without keeping a background page running. |
| `contextMenus` | permissions | Adds right-click quick actions on the Q Brief toolbar icon (Refresh queues now plus direct links to up to 5 enabled queues with live counts) and an "Open in Jira" option when the user highlights a Jira issue key on a webpage. |
| `notifications` | optional_permissions | Optional permission requested only if the user opts in to desktop alerts in Settings; displays a native notification with quick Open / Mark read actions when new issues arrive, change status, or are assigned to the user in a monitored queue. |
| `https://*.atlassian.net/*` | host_permissions | Allows Q Brief to communicate directly with the user's Atlassian Cloud Jira and Jira Service Management site(s) using their authenticated browser session (or optional API token) to fetch configured queues, issue details, and authenticated image attachment previews, submit user-initiated comments/edits/transitions/assignments, and detect open `*.atlassian.net` tabs for one-click site setup. |

## Privacy & Data Use

### Data Collection

**Does the extension collect user data?** No

Q Brief does not collect, store on external servers, transmit to third parties, or analyze any user data. All network requests go directly between the user's browser and their configured `*.atlassian.net` site(s). Non-sensitive preferences sync across the user's signed-in Chrome profiles via `chrome.storage.sync`; optional API tokens and cached issue snapshots remain strictly in `chrome.storage.local`.

### Data Use Certification
- [x] Data is NOT sold to third parties
- [x] Data is NOT used for purposes unrelated to the extension's core functionality
- [x] Data is NOT used for creditworthiness or lending purposes

## Privacy Policy

**Privacy Policy URL** [REQUIRED]
`https://github.com/pfurcode/q-brief/blob/main/PRIVACY.md` *(confirm repo is public before Chrome Web Store submission)*

## Distribution

**Visibility**: Public
**Regions**: All regions

## Developer Info

**Publisher Name** [REQUIRED]
Pawel Furman

**Contact Email** [REQUIRED]
*(Add public Chrome Web Store developer contact email before submission)*

**Support URL / Email** [RECOMMENDED]
`https://github.com/pfurcode/q-brief/issues`

**Homepage URL** [RECOMMENDED]
`https://github.com/pfurcode/q-brief`

## Version History

| Version | Date | Changes | Status |
|---------|------|---------|--------|
| 2.1.0 | 2026-12-14 | JSM Approvals banner with approve/decline actions, full queue loading with sticky pagination, Watch/Unwatch toggle, JSM Request Participants editor, Due date editing & JSM Request type display, and direct Attachment upload. | Ready for release |
| 2.0.0 | 2026-12-13 | Initial Q Brief release: split-pane toolbar popup, Omnibox (`q `) ticket search, toolbar & selection context menus, native JSM queue support & SLAs, inline image attachment previews with lightbox, comment composer + inline edit/delete with JSM Internal note default, worklog logging/edit/delete and time tracking, status transitions with required screen fields, Spaces filtering, work-hours scheduling, Light/Dark/Auto themes, optional interactive desktop notifications, and 10-language localization (`en`, `de`, `fr`, `es`, `it`, `ja`, `ko`, `pt_BR`, `pl`, `zh_CN`). | Ready for assets |

## Review Notes

### Reviewer Testing Instructions
- **Authentication:** Q Brief connects directly to your `*.atlassian.net` site using your active Chrome browser session (or an optional Personal API Token configured in Settings). To test, sign in to any Jira Cloud instance in Chrome, click the Q Brief icon, and click **Connect** (or enter a site URL + API token in Settings).
- **Non-Affiliation:** Q Brief is an independent third-party extension and is not affiliated with, endorsed by, or sponsored by Atlassian. No Atlassian logos or proprietary fonts are bundled.
