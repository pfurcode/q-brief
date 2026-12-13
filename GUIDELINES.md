# Q Brief Engineering & Compliance Guidelines

These guidelines define the architecture, Manifest V3 constraints, licensing/trademark boundaries, security/privacy standards, and git workflow for Q Brief v2.

---

## 1. Tech Stack & Architecture Conventions

### Stack
- **UI & State:** React, TypeScript (strict), Tailwind CSS, Zustand
- **Design System & Typography:** `@atlaskit/tokens` (Light/Dark theme tokens), `@fontsource-variable/inter` (local Inter variable font), `lucide-react` (icons)
- **Tooling & Quality:** Vite, Vitest, ESLint, Prettier

### Directory Structure & Boundaries
- `src/core/` — Pure domain logic, types, Jira Cloud & JSM REST API clients, ADF parser/AST helpers, storage schemas, work-hours scheduler, and backoff utilities. **Must remain framework-agnostic** (no React or DOM imports) so it can be shared safely by both the background service worker and all UI surfaces.
- `src/background/` — Manifest V3 service worker entry point, `chrome.alarms` polling orchestration, badge updates, optional desktop notifications, and message routing.
- `src/ui/` — Shared React components (issue list, issue detail drawer/view, safe ADF renderer, comment composer, queue selector, theme provider, empty/error states).
- `src/popup/` — Toolbar popup entry point (compact, fast-glance split-pane queue triage).
- `src/options/` — Full-page settings UI (Jira Cloud sites, JQL filters & JSM queues, polling interval, work-hours schedule, notification opt-in, theme preference, and About/Disclaimer section).

---

## 2. Licensing & Atlassian Trademark / Brand Compliance

- **Own Code:** Licensed under the **MIT License** ([LICENSE](./LICENSE)).
- **Third-Party Attribution:** All third-party dependencies must be tracked in [THIRD_PARTY_LICENSES.md](./THIRD_PARTY_LICENSES.md). Runtime license notices (Apache 2.0, OFL-1.1, MIT, ISC) must be bundled into `dist/THIRD_PARTY_LICENSES.txt` in every Chrome Web Store release zip.
- **Atlassian Design Tokens Only:** `@atlaskit/tokens` may be used to align Light/Dark surfaces with Jira Cloud. **Never** bundle or display official Atlassian logos, Jira product icons, or proprietary Atlassian fonts (e.g., Charlie Sans / Atlassian Sans). Use Q Brief's own icon assets and `@fontsource-variable/inter`.
- **Consistent Branding:** Always use `Q Brief` (store title: `Q Brief: Queue Tracker for Jira Cloud`) across the manifest, UI, docs, and Chrome Web Store listing. Never embed `Jira` or `Atlassian` in the brand name.
- **Non-Affiliation Disclaimer:** Every public surface (README, Chrome Web Store listing, and Options/About page) must clearly state that Q Brief is an independent third-party extension and is not affiliated with, endorsed by, or sponsored by Atlassian.

---

## 3. Manifest V3 Mandatory Rules

- **Strict CSP:** No `eval()`, no `new Function()`, no inline `<script>` tags, and no remotely hosted code or fonts. All assets must be bundled inside `dist/`.
- **Stateless Service Worker:** Never rely on global in-memory variables surviving between events. Persist all configuration, cached queue snapshots, rate-limit backoff timestamps, and notification state in `chrome.storage.local` (or `chrome.storage.session` for ephemeral runtime state).
- **Polling & Rate Limits:**
  - Use `chrome.alarms` exclusively for scheduled polling (never `setInterval` in the service worker).
  - Enforce a minimum polling interval of **1 minute** (`>= 1` min).
  - Respect HTTP `429 Too Many Requests` (`Retry-After` header) and `5xx` errors with exponential backoff and jitter; pause polling until the backoff window expires.
- **Async Everywhere:** Use `async`/`await` with Chrome's promise-based APIs across the entire codebase; avoid legacy callback nesting.
- **Least-Privilege Permissions:**
  - Required `permissions`: `storage`, `alarms`, `contextMenus`.
  - Optional permissions: `notifications` (requested only when the user enables desktop alerts in Options).
  - `host_permissions`: strictly scoped to `https://*.atlassian.net/*`. Never request `<all_urls>` or `tabs` unless strictly justified and approved.
- **Real PNG Icons:** `manifest.json` icons (`16`, `32`, `48`, `128`) must be real, crisp PNG files — never SVG placeholders.

---

## 4. Privacy, Security & JSM Safety Rules

- **Zero Telemetry / Zero Backend:** Q Brief must never send user data, credentials, issue content, or analytics to any third-party or developer-controlled server. All network requests go directly from the user's browser to their configured `https://*.atlassian.net` site(s) using their existing authenticated Jira Cloud session.
- **Safe ADF Rendering:**
  - Render Atlassian Document Format (ADF) descriptions and comments using typed React components.
  - **Never** use `dangerouslySetInnerHTML`, `innerHTML`, or raw HTML string concatenation.
  - Validate all link `href` attributes to allow only safe protocols (`https:`, `http:`, `mailto:`); reject `javascript:`, `data:`, and `vbscript:`.
- **JSM Comment Safety (Mandatory):**
  - When composing a comment on a Jira Service Management (JSM) request, the composer **must default to Internal note** (`jsdPublic: false`).
  - Switching to **Reply to customer** (`jsdPublic: true`) requires an explicit user toggle with unmistakable visual differentiation (e.g., distinct badge/banner and submit button label such as "Send reply to customer") to prevent accidental customer-facing leaks.

---

## 5. Git Workflow & Code Quality

- **Conventional Commits:** Prefix all commits with standard types: `feat:`, `fix:`, `docs:`, `refactor:`, `test:`, `chore:`, `ci:`. Keep commits focused and atomic.
- **Pre-Commit Verification:** Before committing or opening a pull request, all four checks must pass cleanly:
  1. `npm run typecheck` — zero TypeScript errors
  2. `npm run lint` — zero ESLint warnings/errors
  3. `npm run test` — all Vitest unit tests passing
  4. `npm run build` — clean production bundle in `dist/` (including `dist/THIRD_PARTY_LICENSES.txt`)

---

## 6. UI Layout & Gridlines Policy

*(Recorded 2026-12-13 during Gridlines alignment pass; CSS custom properties live in `src/ui/styles/tokens.css`.)*

Every container defines one text/leading line, at most one box line, and one trailing line. Shared edges across stacked bands (headers, filter bars, lists, cards, footers) read the same CSS custom property rather than per-item nudges:

| Surface / Container | Token | Leading / Trailing Inset | Notes |
| --- | --- | --- | --- |
| Popup — Queue Rail (`aside`, 252px) & Queue Manager | `--rail-inset` | `8px` | Shared across header, search/filter strip, `IssueRow` (`pl-[calc(var(--rail-inset)-3px)]` compensating for the `3px` selection border), Queue Manager rows, and footer. |
| Popup — Ticket Workspace (`section[aria-label="Ticket"]`, 548px) | `--ticket-inset` | `12px` | Shared across sticky ticket header, sticky condensed summary, empty ticket header, and main scroll body. |
| Popup — Help Modal (`role="dialog"`) | `px-4` | `14px` | Shared across modal header, tab strip, content body, and footer (`1rem` at `14px` root font-size). |
| Options — Page Frame (`header`, `main`, `footer`) | `--options-frame-inset` | `16px` (`<640px`), `28px` (`>=640px`) | Shared across sticky header and main container so frame bars lock to the content edges at both 390px and 1440px. |
| Options — Section Cards (`OnboardingChecklist`, `Connection`, `Spaces`, `Display`, `CustomFields`, `Preferences`, `Help`) | `--options-card-inset` | `16px` (`<640px`), `20px` (`>=640px`) | All stacked cards in Options share one card inset. `HelpSection` sidebar `<nav>` uses `calc(var(--options-card-inset) - 10px)` with `10px` tab padding so nav icons land on the `20px` header icon line while active boxes nest at `10px`. |
| Options — Settings Sidebar (`aside nav`) | `p-2` / `px-3` | Box `8px`, Icon `20px` (centre `27px`), Label `43px`, Trailing `23px` | Section headers (`Settings`, `Resources`) start on the icon leading edge; badges/counts centre on one trailing column. |
| Subtle Edge Controls (Two Leading Lines rule) | `--btn-px` (`12px`), `--btn-compact-px` (`9px`), `--btn-icon-pad` (`6px`) | Box inset via `.gridline-subtle-lead`, `.gridline-subtle-trail`, `.gridline-subtle-trail-md`, `.gridline-icon-trail` | Borderless subtle buttons sitting at a container's leading or trailing edge nest their invisible hitbox outward by their horizontal padding so the label or icon ink lands on the container's text line. |
| Icon Columns inside Cards (`Preferences`) | `w-4 h-4` + `gap-2.5` | `16px` icon column | All icon-prefixed section rows (`Preferences`, `Language`, `Desktop alerts`, `Work hours only`) share one icon size and gap so labels align on one vertical line. |
