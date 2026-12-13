# Q Brief v2 — Product Plan

## 1. Vision & Positioning

**Q Brief v2 is "Light Jira + JSM" in Chrome.**

Modern engineering and support teams spend hours context-switching into heavy Jira Cloud tabs just to check if a ticket landed in their queue, read a comment, or move an issue forward. Q Brief v2 eliminates that friction with a fast, client-only Chrome Manifest V3 extension that brings Jira Cloud and Jira Service Management (JSM) triage directly to the browser toolbar and side panel.

### Core Value Pillars
- **Zero Jira Admin Install**: Works immediately for any Jira Cloud or JSM user without installing a Forge/Connect app, configuring OAuth apps, or requesting admin approval.
- **100% Client-Only & Private**: Communicates directly from the browser to the user's `*.atlassian.net` site. No backend servers, no telemetry, no third-party data relay.
- **Built for Both Jira & JSM**: First-class support for both custom JQL queries (Jira Software / Work Management) and native JSM Service Desk Queues, SLA timers, and Internal Notes vs. Customer Replies.
- **2-Second Glance, 20-Second Triage**: Stay in your current tab (code review, monitoring dashboard, docs, email) while keeping live queue awareness and fast issue actions one click away.

### Target Users
- **L1/L2 Support & IT Agents (JSM)**: Monitoring live service desk queues, watching SLA countdowns, adding internal notes, replying to customers, and claiming unassigned tickets.
- **Software Engineers**: Tracking assigned bugs, review-ready tasks, and incident queues without keeping a Jira tab pinned all day.
- **Team Leads & Triage Captains**: Watching incoming team queues across multiple JQL/JSM views and reassigning or transitioning issues quickly.

### Explicit Non-Goals (v2.0)
- Replacing full Jira boards, sprint planning, roadmaps, or issue creation forms with complex custom fields.
- Supporting Jira Server / Data Center (Cloud-only in v2.0; on-prem may be revisited later).
- Running any external proxy, sync server, or analytics backend.

---

## 2. Surface Roles

Q Brief v2 uses three complementary extension surfaces plus the toolbar badge. Each surface has a strict, non-overlapping job.

### 2.1 Toolbar Badge
- **Role**: Passive, peripheral awareness without opening any UI.
- **Behavior**:
  - Displays live **unread** or **total** issue count across user-selected queues (configurable; deduplicated by issue key).
  - Respects **Work Hours** — pauses background polling outside scheduled hours and displays an idle/paused state (or clears the badge).
  - Displays distinct compact error states when the Jira session expires (`!`) or rate-limiting/network errors persist.

### 2.2 Popup (Ultra-Fast 2-Second Glance)
- **Role**: Instant queue check and quick copy/open without rearranging the browser window.
- **Layout & Capabilities**:
  - **Header**: Queue/JQL switcher dropdown, manual refresh button + relative last-synced timestamp, **1-click "Open in Side Panel"** button, and **Settings** shortcut.
  - **Filter Bar**: Instant local search (key, summary, assignee) and sort toggle (Updated, Priority, SLA due, Key).
  - **Compact Issue List**: Issue key, summary (1–2 lines), status lozenge, priority icon, assignee avatar/initials, JSM SLA indicator pill (when applicable), and unread dot.
  - **Quick Row Actions (hover/keyboard)**: Copy issue key, copy Jira URL, open in Jira tab, or open directly in Side Panel issue detail.
  - **Auth Banner**: Graceful inline prompt ("Jira session expired — Open Jira to sign in") when cookies expire, with a 1-click link to the configured Atlassian site.

### 2.3 Side Panel (Persistent Triage Workspace)
- **Role**: Stay open alongside active browser tabs (GitHub, Datadog, Slack, Zendesk, docs) for continuous triage and lightweight issue actions.
- **Layout & Capabilities**:
  - **Master View (Queue/JQL List)**:
    - Persistent queue/JQL tabs or selector (including auto-discovered JSM Queues and custom JQLs).
    - Local search, sort, and quick filter chips (e.g., *Unassigned*, *Assigned to me*, *Breaching SLA*).
    - Issue list with richer metadata than the popup (relative updated time, JSM SLA countdown, unread highlights).
  - **Detail View (Issue Detail Slide-Over)**:
    - **Header**: Issue key (click to open in Jira / copy link), back button, summary, issue type icon, status lozenge, priority, reporter, and assignee.
    - **JSM SLA Bar** (for JSM issues): Live SLA timers (e.g., *Time to first response*, *Time to resolution*) with remaining/breached visual indicators.
    - **Description**: Rendered safely via the built-in ADF React renderer (zero `dangerouslySetInnerHTML`), with graceful fallback cards for complex tables/attachments linking to Jira.
    - **Comment Thread**: Chronological comments rendered via ADF, clearly badging **Internal Note** vs. **Public / Customer Reply** for JSM issues.
    - **Lightweight Actions**:
      - **Comment Composer**: Plain-text / lightweight Markdown input converted to ADF. For JSM issues, **defaults to Internal Note** with an explicit, high-visibility toggle to switch to **Reply to Customer** (preventing accidental customer-facing messages).
      - **Status Transition**: One-click dropdown populated from valid Jira transitions for the issue.
      - **Assign to Me / Reassign**: 1-click "Assign to me" button plus a lightweight user search/picker for reassignment.

### 2.4 Settings / Options Page
- **Role**: Initial setup, queue management, scheduling, and preferences.
- **Sections**:
  1. **Site Connection & Auth**:
     - Jira Cloud site URL (`https://<site>.atlassian.net`).
     - Auth mode selector: **Browser Session (Recommended)** vs. **Personal API Token (Fallback)** (email + token stored in `chrome.storage.local`).
     - **Test Connection** button verifying `/rest/api/3/myself` and displaying the connected account name/avatar and whether JSM API access is available.
  2. **Queue & JQL Manager**:
     - **JSM Discovery**: Auto-discover accessible JSM Service Desks and their Queues; toggle which queues to track.
     - **Custom JQL Manager**: Add, edit, reorder, and validate custom JQL queries with starter **JQL Presets** (e.g., *Assigned to me (open)*, *Reported by me*, *Recently updated in my projects*, *Unassigned in project*).
     - Per-queue toggles: *Include in badge count*, *Enable notifications*.
  3. **Polling & Work Hours Scheduler**:
     - Polling interval slider/selector (**1–15 minutes**, default 3 minutes).
     - Work Hours toggle, active days (Mon–Fri default), start/end time in local timezone, and off-hours badge behavior.
  4. **Notification Rules**:
     - Master toggle for desktop notifications (`chrome.notifications`).
     - Event triggers: *New issue in queue*, *Status changed*, *Assigned to me / Reassigned*.
     - Quiet/throttle options (e.g., bundle when >3 issues arrive in a single poll).
  5. **Appearance & Language**:
     - Theme: **Auto (System) / Light / Dark**.
     - Language selector (EN, PL at launch; extensible via `_locales`).
  6. **About & Licensing**:
     - Version, MIT license summary, third-party attributions, privacy statement ("100% client-only"), and links to source/issues.

---

## 3. Phased MVP Roadmap

### Phase 1 — Foundation & Auth
**Goal**: End-to-end working MV3 extension with Jira Cloud connectivity and fast JQL list views in both Popup and Side Panel.
- **Deliverables**:
  - MV3 scaffold (`popup`, `sidepanel`, `options`, `background` service worker) with React + TypeScript + Tailwind/CSS tokens (Auto/Light/Dark).
  - Options page: Site URL configuration, **Test Connection** via `GET /rest/api/3/myself`, optional host permission request flow.
  - Auth layer: Primary browser session-cookie auth (`credentials: 'include'`) with explicit session-expired / login-redirect detection, plus optional Personal API Token fallback (Basic Auth in `chrome.storage.local`).
  - JQL search integration via `POST /rest/api/3/search/jql` (explicit `fields`, `nextPageToken` pagination, unbounded JQL guard) and `/rest/api/3/search/approximate-count` for counts.
  - Background `chrome.alarms` polling loop + Toolbar Badge count.
  - Popup list view (queue switcher, local search/sort, copy key/link, Open in Side Panel, Settings) + Side Panel list view.
- **Exit Criteria**: User connects their Jira Cloud site in <30 seconds without an admin, sees live JQL issues in Popup and Side Panel, and gets a clear recovery UX when their Atlassian session expires.

### Phase 2 — JSM Queues & Issue Detail
**Goal**: First-class JSM Queue support and full read-only triage in the Side Panel.
- **Deliverables**:
  - JSM Service Desk & Queue auto-discovery (`GET /rest/servicedeskapi/servicedesk`, `/queue`, `/queue/{queueId}/issue`) with graceful degradation when the user lacks a JSM license.
  - Queue Manager in Options supporting mixed JSM Queues + custom JQL queries.
  - Side Panel **Issue Detail slide-over** (`GET /rest/api/3/issue/{key}`).
  - **Safe ADF React Renderer** supporting common text/block/list/code/mention/card nodes with zero `dangerouslySetInnerHTML` and safe fallback for unsupported nodes.
  - **JSM SLA Badges** (`GET /rest/servicedeskapi/request/{issueKey}/sla`) displayed in Issue Detail and optionally surfaced on queue cards.
- **Exit Criteria**: A JSM agent can discover their service desk queues, open any ticket in the Side Panel, inspect SLA timers, and safely read descriptions and comments.

### Phase 3 — Light Actions
**Goal**: Complete common triage actions directly from the Side Panel without opening a Jira tab.
- **Deliverables**:
  - **ADF Comment Builder** (plain text + basic Markdown → valid ADF JSON).
  - **Commenting**:
    - Standard Jira issues: `POST /rest/api/3/issue/{key}/comment`.
    - JSM issues: `POST /rest/servicedeskapi/request/{issueKey}/comment` (`{ body, public }`), defaulting strictly to **Internal Note** (`public: false`) with an explicit toggle for **Customer Reply** (`public: true`).
  - **Status Transitions**: Fetch valid transitions (`GET /rest/api/3/issue/{key}/transitions`) and execute (`POST .../transitions`) with optimistic/refresh feedback.
  - **Assignee Actions**: 1-click **Assign to Me** and lightweight **Reassign** (`PUT /rest/api/3/issue/{key}/assignee` + assignable user lookup).
  - Error handling for transitions requiring mandatory screen fields (clear message + 1-click "Complete in Jira" link).
- **Exit Criteria**: Users can claim, comment on (internally or publicly), and transition issues from the Side Panel with reliable confirmation and error recovery.

### Phase 4 — Smart Alerts & Store Relaunch
**Goal**: Proactive, non-noisy notifications, full scheduling, localization, and Chrome Web Store launch readiness.
- **Deliverables**:
  - **Issue Diff Engine** in background worker comparing snapshots (`new`, `status_changed`, `reassigned`) across tracked queues with cross-queue deduplication.
  - **Desktop Notifications** (`chrome.notifications`) with click-to-open (Side Panel or Jira tab) and batching when multiple updates land together.
  - **Work Hours Scheduler** pausing polling and adjusting badge state outside configured hours/days.
  - **i18n**: Chrome `_locales` structure with **English (`en`)** and **Polish (`pl`)** translations at launch.
  - **Chrome Web Store Relaunch**: Privacy policy/disclosures, store screenshots (Popup, Side Panel, JSM SLA + Internal Note, Options), permission justifications, and release checklist.
- **Exit Criteria**: Extension runs quietly during work hours, alerts accurately on queue changes without spam, supports EN & PL, and passes Chrome Web Store review.

---

## 4. Open Decisions (Confirm Before Phase 1 Coding)

Please confirm preferences on the following items before Phase 1 implementation begins:

1. **Host Permissions Strategy**:
   - *Option A (Recommended for CWS review)*: Request `optional_host_permissions: ["https://*.atlassian.net/*"]` and prompt the user via `chrome.permissions.request` when they enter their site URL in Options.
   - *Option B*: Declare `host_permissions: ["https://*.atlassian.net/*"]` statically in `manifest.json` (simpler onboarding, slightly stricter Chrome Web Store review justification).
2. **Single Site vs. Multi-Site in v2.0**:
   - *Recommendation*: Design the storage schema with a `sites[]` array (or `siteId` foreign key) so multi-site is easy later, but ship a **single active site** UI in v2.0 to keep onboarding and cookie handling simple.
3. **Default Badge Count Semantics**:
   - *Option A (Recommended)*: Show **total open issues** across badge-enabled queues by default, with a toggle for **unread-only** count.
   - *Option B*: Default to **unread-only** count (cleaner badge, requires users to open the list to clear).
4. **Side Panel Entry Behavior**:
   - Clicking the toolbar icon opens the **Popup** (with a 1-click "Open in Side Panel" button), rather than replacing the popup with the side panel. Confirm this default (we can optionally add a setting in Phase 4 to open Side Panel directly on toolbar click).
5. **Personal API Token Fallback Timing**:
   - Include the Basic Auth API Token fallback in **Phase 1** (helps users whose orgs enforce strict third-party/SameSite cookie policies or who use separate browser profiles) vs. deferring to Phase 2. *Plan currently includes it in Phase 1.*
6. **JSM Comment Visibility Default**:
   - Confirm that JSM comments **always default to Internal Note (`public: false`)** on every new comment composition, requiring an explicit toggle per comment to send a Customer Reply.
