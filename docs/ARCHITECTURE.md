# Q Brief v2 — Technical Architecture

## 1. System Overview & Constraints

Q Brief v2 is a **Chrome Extension Manifest V3** application built with **TypeScript + React**. It runs entirely on the client with no external backend:

- **Background Service Worker (`src/background/`)**: Stateless MV3 event-driven worker owning `chrome.alarms` polling, rate-limit backoff, snapshot diffing, toolbar badge updates, and `chrome.notifications`.
- **UI Surfaces (`src/popup/`, `src/sidepanel/`, `src/options/`)**: Independent HTML/React entry points sharing a common UI component library (`src/ui/`) and domain/API layer (`src/core/`).
- **Direct Atlassian Communication**: API requests go directly to `https://<site>.atlassian.net` using either browser session cookies or an optional Personal API Token.

---

## 2. Module Layout

```text
src/
├── core/                       # Pure TypeScript domain, API, ADF, storage, messaging
│   ├── api/
│   │   ├── client.ts           # Fetch wrapper, auth injection, timeout, error & redirect detection
│   │   ├── jira.ts             # Jira Cloud REST v3 endpoints (search/jql, issue, comments, transitions, assignee, myself)
│   │   ├── jsm.ts              # JSM Cloud REST endpoints (servicedesk, queues, request comment, SLA)
│   │   └── jql.ts              # Unbounded JQL guard, presets, query normalization
│   ├── adf/
│   │   ├── types.ts            # Minimal ADF node & mark TypeScript types
│   │   ├── builder.ts          # Plain-text / lightweight Markdown -> ADF JSON builder
│   │   └── sanitize.ts         # URL protocol allowlist & text helpers
│   ├── storage/
│   │   ├── schema.ts           # SyncStorageSchema & LocalStorageSchema + version migrations
│   │   └── repo.ts             # Typed chrome.storage.sync / local wrappers
│   ├── messaging/
│   │   ├── protocol.ts         # Discriminated-union RuntimeMessage & RuntimeResponse types
│   │   └── bus.ts              # Typed sendMessage / onMessage helpers
│   ├── diff/
│   │   └── engine.ts           # Queue snapshot diffing (new, status_changed, reassigned) + dedupe
│   └── schedule/
│       └── workHours.ts        # Work-hours evaluation & next-active-window calculator
├── background/
│   ├── index.ts                # Service worker entry: alarm, message, notification & install listeners
│   ├── poller.ts               # Orchestrates queue polling, 429/Retry-After backoff, snapshot persistence
│   ├── badge.ts                # Toolbar badge text/color state machine
│   └── notifications.ts        # Desktop notification formatting, batching & click routing
├── ui/                         # Shared React components & hooks
│   ├── components/
│   │   ├── AdfRenderer.tsx     # Safe React ADF renderer (zero dangerouslySetInnerHTML)
│   │   ├── IssueRow.tsx        # Compact/expanded issue row with status, priority, SLA pill
│   │   ├── SlaBadge.tsx        # JSM SLA countdown / breached indicator
│   │   ├── StatusLozenge.tsx   # Atlassian-style status category badge
│   │   └── AuthBanner.tsx      # Session-expired / permission-missing inline recovery banner
│   ├── hooks/
│   │   ├── useStorage.ts       # Reactive subscription to chrome.storage changes
│   │   └── useTheme.ts         # Auto/Light/Dark class management
│   └── styles/
│       └── tokens.css          # Theme CSS variables (light/dark)
├── popup/                      # Fast 2-second glance entry point
│   ├── index.html
│   ├── main.tsx
│   └── PopupApp.tsx
├── sidepanel/                  # Persistent triage workspace entry point
│   ├── index.html
│   ├── main.tsx
│   ├── SidePanelApp.tsx
│   ├── IssueDetail.tsx         # Detail slide-over (metadata, SLA, ADF description, comments)
│   └── ActionBar.tsx           # Comment composer (Internal/Public toggle), transitions, assign
└── options/                    # Settings & configuration entry point
    ├── index.html
    ├── main.tsx
    ├── OptionsApp.tsx
    ├── ConnectionSection.tsx   # Site URL, auth mode, Test Connection
    ├── QueueManager.tsx        # JSM Service Desk/Queue discovery + custom JQL CRUD
    └── ScheduleSection.tsx     # Polling interval, work hours, notifications, theme, i18n
```

---

## 3. Jira Cloud v3 REST API Integration

All Jira Cloud endpoints target `${siteUrl}/rest/api/3/...` with `Accept: application/json`.

### 3.1 JQL Search & Badge Counts
Jira Cloud deprecated legacy `/rest/api/3/search`. Q Brief v2 exclusively uses the enhanced search API:

- **List Issues**: `POST /rest/api/3/search/jql`
  - **Request Body**:
    ```json
    {
      "jql": "assignee = currentUser() AND statusCategory != Done ORDER BY updated DESC",
      "maxResults": 50,
      "nextPageToken": "<optional cursor from previous page>",
      "fields": [
        "summary",
        "status",
        "priority",
        "assignee",
        "issuetype",
        "updated",
        "created",
        "project"
      ]
    }
    ```
  - Always pass an explicit `fields` allowlist (the enhanced endpoint returns only `id` by default if `fields` is omitted).
  - Paginate using `nextPageToken` until `!response.nextPageToken` or the UI page cap is reached.
- **Approximate Count (for Badge / Queue Totals)**: `POST /rest/api/3/search/approximate-count`
  - Body: `{ "jql": "<bounded jql>" }` → `{ "count": number }`.
  - Used when a queue exceeds the fetched page size so badge counts stay fast and low-bandwidth.
- **Unbounded JQL Guard (`src/core/api/jql.ts`)**:
  - `/rest/api/3/search/jql` rejects unbounded queries (e.g., `""`, `ORDER BY updated DESC`, or `status != Done` without a bounding filter) with HTTP `400`.
  - Before saving a custom JQL in Options (and as a runtime safeguard), `jql.ts` checks for at least one bounding clause (e.g., `project`, `assignee`, `reporter`, `created`, `updated`, `key`, `issuekey`, `sprint`, `filter`, `parent`, or `id`). If absent, Options warns the user and offers to append a safe bound (e.g., `updated >= -30d`) or validates live against `/rest/api/3/search/approximate-count`.

### 3.2 Issue Detail & Light Actions
- **Current User / Connection Test**: `GET /rest/api/3/myself`
  - Returns `accountId`, `displayName`, `emailAddress`, `avatarUrls`. Cached in `LocalStorageSchema.currentUser` for "Assign to me" and diffing.
- **Issue Detail**: `GET /rest/api/3/issue/{key}?fields=summary,description,status,priority,assignee,reporter,issuetype,comment,created,updated,project`
  - Returns ADF for `description` and each `comment.comments[].body`.
- **Add Comment (Non-JSM Issues)**: `POST /rest/api/3/issue/{key}/comment`
  - Body: `{ "body": <AdfDoc> }`.
- **List Valid Transitions**: `GET /rest/api/3/issue/{key}/transitions`
  - Populates the transition menu dynamically per issue.
- **Execute Transition**: `POST /rest/api/3/issue/{key}/transitions`
  - Body: `{ "transition": { "id": "<transitionId>" } }`.
  - If Jira returns `400` due to required screen fields, the UI surfaces a clear notice with a direct "Complete transition in Jira" link.
- **Assign / Reassign**: `PUT /rest/api/3/issue/{key}/assignee`
  - Body: `{ "accountId": "<accountId>" }` (or `{ "accountId": null }` to unassign).
  - Optional user picker queries `GET /rest/api/3/user/assignable/search?issueKey={key}&query={q}&maxResults=10`.

---

## 4. JSM Cloud REST API Integration

All JSM endpoints target `${siteUrl}/rest/servicedeskapi/...` with `Accept: application/json`.

### 4.1 Discovery & Queue Polling
- **List Service Desks**: `GET /rest/servicedeskapi/servicedesk?start=0&limit=50`
  - Paginated via `start`, `limit`, and `isLastPage`.
  - If the endpoint returns `403` or `404` (user has Jira Software without JSM), Q Brief marks JSM as unavailable for the site and hides JSM queue discovery without surfacing errors.
- **List Queues for a Service Desk**: `GET /rest/servicedeskapi/servicedesk/{serviceDeskId}/queue?includeCount=true&start=0&limit=50`
  - Returns queue `id`, `name`, `jql`, and `issueCount`.
- **Fetch Issues in a Queue**: `GET /rest/servicedeskapi/servicedesk/{serviceDeskId}/queue/{queueId}/issue?start=0&limit=50`
  - Returns issues with standard `key` and `fields` payloads compatible with the shared `IssueSummary` normalizer.

### 4.2 JSM Request Actions & SLA
- **SLA Timers**: `GET /rest/servicedeskapi/request/{issueKey}/sla`
  - Fetches ongoing and completed SLA cycles (`ongoingCycle.remainingTime`, `ongoingCycle.breached`, `ongoingCycle.paused`).
  - Rendered on-demand in Issue Detail (and optionally cached briefly per issue to avoid multiplying poll request volume).
- **JSM Comment (Internal Note vs. Customer Reply)**: `POST /rest/servicedeskapi/request/{issueKey}/comment`
  - Body:
    ```json
    {
      "body": "<plain text or wiki-safe string>",
      "public": false
    }
    ```
  - **Safety invariant**: The UI composer **always initializes `public: false` (Internal Note)** whenever an issue is opened or after a comment is submitted. Switching to Customer Reply (`public: true`) requires an explicit toggle and changes the submit button label/color (e.g., *"Post Internal Note"* vs. *"Send Customer Reply"*).
  - Note: For JSM issues where rich ADF formatting is needed on internal notes, `/rest/api/3/issue/{key}/comment` with `{ body: <AdfDoc>, properties: [{ key: "sd.public.comment", value: { internal: true } }] }` is an alternative; v2 uses the official JSM `/rest/servicedeskapi/request/{issueKey}/comment` endpoint as the primary path for clear `public: boolean` semantics.

---

## 5. Auth & Request Strategy

### 5.1 Primary Mode: Browser Session Cookies
- **Mechanism**: `fetch(url, { credentials: 'include', headers })`.
- **Write Safety Header**: All mutating requests (`POST`, `PUT`, `DELETE`) include `X-Atlassian-Token: no-check` so Jira Cloud's XSRF filter accepts authenticated extension requests without requiring a page-embedded token.
- **Session-Expired & Login-Redirect Detection**:
  Atlassian sites sometimes respond to expired cookies with `401`, `403`, or a `302` redirect to `https://id.atlassian.com/login` (which `fetch` follows and returns `200 OK` with `text/html`). `src/core/api/client.ts` explicitly checks:
  1. `response.status === 401` → `AuthError('SESSION_EXPIRED')`.
  2. `response.redirected` with a different origin (e.g., `id.atlassian.com`) → `AuthError('SESSION_EXPIRED')`.
  3. Non-JSON `Content-Type` (e.g., `text/html`) on an API endpoint → `AuthError('SESSION_EXPIRED')`.
  4. `response.status === 403` → `AuthError('FORBIDDEN')` (distinguishes insufficient permissions from expired session when `/myself` succeeds).
- **UX Recovery**: On `SESSION_EXPIRED`, the background worker sets the badge to `!`, pauses polling retries until the user signs in or triggers a manual refresh, and surfaces `AuthBanner` with a 1-click link to `${siteUrl}`.

### 5.2 Optional Fallback: Personal API Token
- **Mechanism**: User enters Atlassian account `email` + API `token` in Options.
- **Storage**: Stored **exclusively in `chrome.storage.local`** (never `chrome.storage.sync`), cleared immediately if the user switches back to session mode or disconnects.
- **Request Headers**: `Authorization: Basic ${btoa(`${email}:${token}`)}` with `credentials: 'omit'` so stale browser cookies cannot interfere with Basic Auth.

### 5.3 Permissions & Resilience
- **Host Permissions**: Request `https://<site>.atlassian.net/*` (or `https://*.atlassian.net/*`) via `optional_host_permissions` during site setup (final choice tracked in Product Plan Open Decisions).
- **Timeouts**: Every `fetch` uses an `AbortController` timeout (default 15s for reads, 20s for writes).
- **Normalized Errors**: `ApiError` union (`SESSION_EXPIRED`, `FORBIDDEN`, `RATE_LIMITED`, `INVALID_JQL`, `VALIDATION_ERROR`, `NETWORK_ERROR`, `UNKNOWN`) so UI components never parse raw HTTP responses.

---

## 6. ADF (Atlassian Document Format) Strategy

### 6.1 Safe React Renderer (`src/ui/components/AdfRenderer.tsx`)
Jira Cloud v3 returns issue descriptions and comments as ADF JSON trees. Q Brief v2 renders ADF **purely as React elements — zero `dangerouslySetInnerHTML`, zero HTML string concatenation**.

- **Supported Nodes**:
  - Document & Blocks: `doc`, `paragraph`, `heading` (levels 1–6), `blockquote`, `codeBlock` (with language label), `rule` (`<hr />`), `hardBreak` (`<br />`).
  - Lists: `bulletList`, `orderedList`, `listItem`.
  - Inline: `text`, `mention` (styled `@Name` chip), `inlineCard` (clean external link pill), `emoji` (shortName/text fallback).
- **Supported Text Marks**:
  - `strong`, `em`, `code`, `strike`, `underline`, `link` (rendered with `target="_blank" rel="noopener noreferrer"`), `textColor` (applied only if valid hex color).
- **Security & Sanitization (`src/core/adf/sanitize.ts`)**:
  - All `link` and `inlineCard` URLs are validated against an allowlist (`https:`, `http:`, `mailto:`); `javascript:`, `data:`, and malformed URLs render as inert plain text.
  - Recursive render depth is capped (e.g., max depth 32) to prevent stack exhaustion on malformed payloads.
- **Graceful Fallback for Unsupported Nodes**:
  - Nodes like `table`, `mediaSingle`, `mediaGroup`, `panel`, `expand`, or `extension` render a compact, styled placeholder pill (e.g., `[Table — view in Jira]`, `[Attachment — view in Jira]`) while still recursively rendering any nested text content where safe (e.g., inside `panel` or `expand`).

### 6.2 Lightweight Comment-to-ADF Builder (`src/core/adf/builder.ts`)
Converts plain text and lightweight Markdown from the Side Panel comment composer into valid ADF v1 JSON:
- Double newlines → separate `paragraph` nodes; single newlines → `hardBreak`.
- Triple-backtick fenced blocks (`` ```lang ... ``` ``) → `codeBlock`.
- Lines starting with `- ` or `* ` → `bulletList` / `listItem`.
- Inline formatting: `` `code` `` (`code` mark), `**bold**` (`strong` mark), `*italic*` (`em` mark), and bare `https://...` URLs (`link` mark).
- Always outputs a valid `{ version: 1, type: 'doc', content: [...] }` document, falling back safely to plain paragraph text on any ambiguous syntax.

---

## 7. MV3 Background Polling, Work-Hours & Diff Engine

### 7.1 Stateless Service Worker & `chrome.alarms`
MV3 service workers terminate after ~30 seconds of idle time. Q Brief v2 keeps **zero authoritative state in memory**:
- **Alarm Registration**: On `chrome.runtime.onInstalled`, `chrome.runtime.onStartup`, and settings updates, the worker ensures a single `jiraq-poll` alarm (`periodInMinutes: config.polling.intervalMinutes`, clamped to `1–15`).
- **One-Shot Backoff Alarm**: When rate-limited, polling schedules a one-shot `jiraq-backoff` alarm and skips regular `jiraq-poll` ticks until `backoffUntil` passes.

### 7.2 Rate Limiting (`429` / `Retry-After`) & Exponential Backoff
- On HTTP `429` (or `503`):
  1. Parse the `Retry-After` header (seconds or HTTP-date).
  2. If absent, compute exponential backoff: `min(baseMs * 2^attempt, maxMs)` with ±20% jitter (e.g., 30s → 60s → 120s → 240s, capped at 15 min).
  3. Persist `{ consecutiveErrors, backoffUntil, lastError }` in `chrome.storage.local`.
  4. Reset `consecutiveErrors = 0` and clear `backoffUntil` on the next successful poll.
- Concurrency cap: Poll at most 2–3 queues concurrently per cycle to stay well below Atlassian burst limits.

### 7.3 Work-Hours Evaluation (`src/core/schedule/workHours.ts`)
- Before executing a scheduled poll (manual user refresh always bypasses work hours):
  - Check `config.workHours.enabled`.
  - Evaluate current local day (`0–6`) and `HH:MM` against `days`, `startTime`, and `endTime`.
  - Outside work hours: skip network calls, set `syncStatus.state = 'paused_off_hours'`, and apply the configured off-hours badge mode (clear badge or dim color).

### 7.4 Snapshot Diff Engine (`src/core/diff/engine.ts`)
- For each enabled queue, `LocalStorageSchema.snapshots[queueId]` stores the last fetched list of lightweight issue fingerprints:
  ```ts
  interface IssueFingerprint {
    key: string;
    statusId: string;
    statusName: string;
    assigneeAccountId: string | null;
    updated: string;
  }
  ```
- On each poll (skipping diff notifications on the very first baseline fetch for a queue):
  - **`new`**: Issue key exists in current fetch but not in previous snapshot.
  - **`status_changed`**: Key exists in both, and `statusId` changed.
  - **`reassigned`**: Key exists in both, and `assigneeAccountId` changed (with a flag for `assignedToMe`).
- **Cross-Queue Deduplication**: If the same issue key appears in multiple tracked queues in one poll cycle, events are deduplicated by `(issueKey, eventType)` before triggering `chrome.notifications`.
- **Notification Batching**: If a single poll produces >3 qualifying events, emit one summary notification (e.g., *"5 queue updates — 3 new issues, 2 status changes"*) instead of spamming the OS notification tray.
- **Unread Tracking**: Newly detected issue keys (or updated ones) are added to `LocalStorageSchema.unreadKeys`; opening an issue in the Side Panel or clicking "Mark all read" removes keys from `unreadKeys`.

---

## 8. TypeScript Storage Schemas & Runtime Message Protocol

### 8.1 `chrome.storage.sync` Schema (User Configuration)
Small, portable, strictly free of secrets (well under Chrome's 100 KB total / 8 KB per-item sync quotas).

```ts
export type AuthMode = 'session' | 'api_token';
export type ThemeMode = 'auto' | 'light' | 'dark';
export type BadgeCountMode = 'total' | 'unread';
export type QueueKind = 'jql' | 'jsm_queue';

export interface SiteConfig {
  id: string;                 // e.g., 'default' (future-proofed for multi-site)
  baseUrl: string;            // Normalized, no trailing slash: "https://acme.atlassian.net"
  authMode: AuthMode;
}

export interface QueueConfig {
  id: string;                 // Stable UUID
  siteId: string;
  kind: QueueKind;
  name: string;
  enabled: boolean;
  includeInBadge: boolean;
  notify: boolean;
  // For kind === 'jql'
  jql?: string;
  // For kind === 'jsm_queue'
  serviceDeskId?: string;
  jsmQueueId?: string;
}

export interface WorkHoursConfig {
  enabled: boolean;
  days: number[];             // 0 (Sun) .. 6 (Sat), default [1, 2, 3, 4, 5]
  startTime: string;          // "09:00" (24h local time)
  endTime: string;            // "18:00"
  offHoursBadge: 'hide' | 'dim';
}

export interface NotificationConfig {
  enabled: boolean;
  onNewIssue: boolean;
  onStatusChanged: boolean;
  onReassignedToMe: boolean;
  batchThreshold: number;     // Default 3
}

export interface SyncStorageSchema {
  schemaVersion: 1;
  site: SiteConfig | null;
  queues: QueueConfig[];
  polling: {
    intervalMinutes: number;  // 1..15, default 3
  };
  workHours: WorkHoursConfig;
  notifications: NotificationConfig;
  ui: {
    theme: ThemeMode;
    badgeMode: BadgeCountMode;
    locale: 'auto' | 'en' | 'pl';
    defaultQueueId: string | null;
  };
}
```

### 8.2 `chrome.storage.local` Schema (Secrets, Caches & Runtime State)
Device-local data that must never sync or that changes frequently.

```ts
export interface ApiTokenCredentials {
  email: string;
  token: string;
}

export interface CurrentUser {
  accountId: string;
  displayName: string;
  emailAddress?: string;
  avatarUrl?: string;
  jsmAvailable: boolean;
}

export interface IssueSummary {
  id: string;
  key: string;
  summary: string;
  issueType: { name: string; iconUrl?: string };
  status: { id: string; name: string; categoryKey: 'new' | 'indeterminate' | 'done' | 'undefined' };
  priority?: { id: string; name: string; iconUrl?: string };
  assignee?: { accountId: string; displayName: string; avatarUrl?: string } | null;
  projectKey: string;
  updated: string;            // ISO timestamp
  created: string;
  isJsmRequest?: boolean;
}

export interface QueueSnapshot {
  queueId: string;
  fetchedAt: number;          // Epoch ms
  totalCount: number;         // From approximate-count or JSM queue metadata
  issues: IssueSummary[];
  nextPageToken?: string;
}

export interface SyncRuntimeState {
  status: 'idle' | 'syncing' | 'error' | 'auth_required' | 'rate_limited' | 'paused_off_hours';
  lastSyncAt: number | null;
  lastError?: {
    code: string;
    message: string;
    at: number;
  };
  backoffUntil: number | null;
  consecutiveErrors: number;
}

export interface LocalStorageSchema {
  schemaVersion: 1;
  credentials?: Record<string, ApiTokenCredentials>; // Keyed by siteId; only populated in api_token mode
  currentUser: CurrentUser | null;
  snapshots: Record<string, QueueSnapshot>;          // Keyed by queueId
  unreadKeys: string[];                              // Deduplicated issue keys
  syncState: SyncRuntimeState;
}
```

### 8.3 Typed Runtime Message Protocol (`src/core/messaging/protocol.ts`)
UI surfaces read cached state directly from `chrome.storage.local` (for instant render with zero SW cold-start latency) and send typed messages to the background worker for side effects and fresh API operations.

```ts
export type RuntimeMessage =
  | { type: 'POLL_NOW'; queueId?: string }
  | { type: 'TEST_CONNECTION'; site: SiteConfig; credentials?: ApiTokenCredentials }
  | { type: 'DISCOVER_JSM_QUEUES'; siteId: string }
  | { type: 'FETCH_ISSUE_DETAIL'; issueKey: string; includeSla?: boolean }
  | { type: 'POST_COMMENT'; issueKey: string; bodyText: string; isJsm: boolean; isPublic: boolean }
  | { type: 'GET_TRANSITIONS'; issueKey: string }
  | { type: 'TRANSITION_ISSUE'; issueKey: string; transitionId: string }
  | { type: 'ASSIGN_ISSUE'; issueKey: string; accountId: string | null }
  | { type: 'MARK_READ'; issueKeys: string[] }
  | { type: 'MARK_ALL_READ'; queueId?: string }
  | { type: 'OPEN_SIDE_PANEL'; windowId?: number; issueKey?: string };

export type RuntimeResponse<T = unknown> =
  | { ok: true; data: T }
  | { ok: false; error: { code: string; message: string; status?: number } };
```

### 8.4 Surface Coordination (Popup → Side Panel)
- When the user clicks **"Open in Side Panel"** (or clicks an issue row to inspect it) from the Popup:
  1. The Popup invokes `chrome.sidePanel.open({ windowId })` directly within the user gesture handler (MV3 requires `sidePanel.open` to run in response to a user gesture).
  2. If an `issueKey` was selected, the Popup writes `{ pendingIssueKey, at }` to `chrome.storage.session` (or sends a message) so the Side Panel opens directly to that issue's detail slide-over.
