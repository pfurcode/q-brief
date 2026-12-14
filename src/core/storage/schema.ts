export type AuthMode = 'session' | 'api_token';
export type ThemeMode = 'auto' | 'light' | 'dark';
export type BadgeCountMode = 'total' | 'unread';
export type QueueKind = 'jql' | 'jsm_queue';
export type CustomFieldKind =
  | 'text'
  | 'select'
  | 'multiselect'
  | 'user'
  | 'date'
  | 'number'
  | 'assets'
  | 'other';

export interface CustomFieldConfig {
  id: string;
  label: string;
  kind: CustomFieldKind;
  enabled: boolean;
  showInList: boolean;
}

export interface IssueSummaryCustomField {
  id: string;
  label: string;
  text: string;
}

export interface SiteConfig {
  id: string;
  baseUrl: string;
  authMode: AuthMode;
}

export interface SpaceConfig {
  id: string;
  key: string;
  name: string;
  projectTypeKey?: string;
  avatarUrl?: string;
  enabled: boolean;
}

export interface QueueConfig {
  id: string;
  siteId: string;
  kind: QueueKind;
  name: string;
  enabled: boolean;
  includeInBadge: boolean;
  notify: boolean;
  jql?: string;
  serviceDeskId?: string;
  jsmQueueId?: string;
}

export interface WorkHoursConfig {
  enabled: boolean;
  days: number[];
  startTime: string;
  endTime: string;
  offHoursBadge: 'hide' | 'dim';
}

export interface NotificationConfig {
  enabled: boolean;
  onNewIssue: boolean;
  onStatusChanged: boolean;
  onReassignedToMe: boolean;
  batchThreshold: number;
}

export type SupportedLocale =
  | 'en'
  | 'de'
  | 'fr'
  | 'es'
  | 'ja'
  | 'pt_BR'
  | 'pl'
  | 'it'
  | 'ko'
  | 'zh_CN';
export type LocaleSetting = 'auto' | SupportedLocale;

export const PAGE_SIZE_OPTIONS = [10, 25, 50, 100] as const;
export const DEFAULT_PAGE_SIZE = 25;

export interface DisplayOptions {
  /** Show Labels row in ticket Details card */
  showLabels: boolean;
  /** Show Reporter field in ticket Details card */
  showReporter: boolean;
  /** Show Assignee field in ticket Details card */
  showAssignee: boolean;
  /** Show Priority badge in ticket header */
  showPriority: boolean;
  /** Show Created & Updated timestamps in ticket Details card */
  showDates: boolean;
  /** Show JSM SLA strip in ticket view */
  showSlas: boolean;
  /** Show Related issues (Parent, Subtasks, Linked issues) section */
  showRelatedIssues: boolean;
  /** Show Attachments gallery section */
  showAttachments: boolean;
  /** Show Status lozenge on each row in the issue list */
  listShowStatus: boolean;
  /** Show Assignee row on each row in the issue list */
  listShowAssignee: boolean;
  /** Show Priority icon on each row in the issue list */
  listShowPriority: boolean;
  /** Show relative Updated timestamp on each row in the issue list */
  listShowUpdated: boolean;
  /** Number of issues displayed per page in the popup issue list */
  pageSize: number;
}

export const DEFAULT_DISPLAY_OPTIONS: DisplayOptions = {
  showLabels: true,
  showReporter: true,
  showAssignee: true,
  showPriority: true,
  showDates: true,
  showSlas: true,
  showRelatedIssues: true,
  showAttachments: true,
  listShowStatus: true,
  listShowAssignee: true,
  listShowPriority: true,
  listShowUpdated: true,
  pageSize: DEFAULT_PAGE_SIZE,
};

export interface SyncStorageSchema {
  schemaVersion: 1;
  site: SiteConfig | null;
  queues: QueueConfig[];
  spaces: SpaceConfig[];
  customFields: CustomFieldConfig[];
  polling: {
    intervalMinutes: number;
  };
  workHours: WorkHoursConfig;
  notifications: NotificationConfig;
  ui: {
    theme: ThemeMode;
    badgeMode: BadgeCountMode;
    locale: LocaleSetting;
    defaultQueueId: string | null;
    display: DisplayOptions;
  };
}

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
  status: {
    id: string;
    name: string;
    categoryKey: 'new' | 'indeterminate' | 'done' | 'undefined';
  };
  priority?: { id: string; name: string; iconUrl?: string };
  assignee?: { accountId: string; displayName: string; avatarUrl?: string } | null;
  projectKey: string;
  projectName?: string;
  projectAvatarUrl?: string;
  updated: string;
  created: string;
  isJsmRequest?: boolean;
  customFields?: IssueSummaryCustomField[];
}

export interface QueueSnapshot {
  queueId: string;
  fetchedAt: number;
  totalCount: number;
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
  credentials?: Record<string, ApiTokenCredentials>;
  currentUser: CurrentUser | null;
  snapshots: Record<string, QueueSnapshot>;
  unreadKeys: string[];
  commentDrafts: Record<string, string>;
  assetLabels: Record<string, string>;
  /** Per-field list of known Assets objectIds (powers searchable pickers & team export). */
  fieldAssetIds: Record<string, string[]>;
  assetsWorkspaceId?: string | null;
  assetsLookupForbidden?: boolean;
  syncState: SyncRuntimeState;
}

export const SYNC_STORAGE_KEY = 'jiraq_sync_v1';
export const LOCAL_STORAGE_KEY = 'jiraq_local_v1';

export const DEFAULT_SYNC_STORAGE: SyncStorageSchema = {
  schemaVersion: 1,
  site: null,
  queues: [],
  spaces: [],
  customFields: [],
  polling: {
    intervalMinutes: 3,
  },
  workHours: {
    enabled: false,
    days: [1, 2, 3, 4, 5],
    startTime: '09:00',
    endTime: '18:00',
    offHoursBadge: 'hide',
  },
  notifications: {
    enabled: false,
    onNewIssue: true,
    onStatusChanged: true,
    onReassignedToMe: true,
    batchThreshold: 3,
  },
  ui: {
    theme: 'auto',
    badgeMode: 'total',
    locale: 'auto',
    defaultQueueId: null,
    display: { ...DEFAULT_DISPLAY_OPTIONS },
  },
};

export const DEFAULT_LOCAL_STORAGE: LocalStorageSchema = {
  schemaVersion: 1,
  credentials: {},
  currentUser: null,
  snapshots: {},
  unreadKeys: [],
  commentDrafts: {},
  assetLabels: {},
  fieldAssetIds: {},
  assetsWorkspaceId: null,
  assetsLookupForbidden: false,
  syncState: {
    status: 'idle',
    lastSyncAt: null,
    backoffUntil: null,
    consecutiveErrors: 0,
  },
};

const SUBDOMAIN_RE = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i;

/**
 * Normalizes a Jira Cloud site input (bare subdomain, hostname, or full URL)
 * into a clean `https://<subdomain>.atlassian.net` origin without trailing slash.
 */
export function normalizeSiteUrl(input: string): string {
  const trimmed = input.trim();
  if (!trimmed) {
    throw new Error('Site URL cannot be empty. Enter your *.atlassian.net site or subdomain.');
  }

  // Bare subdomain (e.g. "acme" or "my-team")
  if (!trimmed.includes('.') && !trimmed.includes('://') && !trimmed.includes('/')) {
    if (!SUBDOMAIN_RE.test(trimmed)) {
      throw new Error(
        `Invalid Atlassian subdomain "${trimmed}". Use letters, numbers, and hyphens only.`,
      );
    }
    return `https://${trimmed.toLowerCase()}.atlassian.net`;
  }

  // Reject explicit non-HTTPS schemes before prepending https://
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) && !/^https:\/\//i.test(trimmed)) {
    throw new Error('Jira Cloud site URL must use HTTPS (https://<site>.atlassian.net).');
  }

  const candidate = /^https:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;

  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    throw new Error(`Invalid site URL "${trimmed}". Expected https://<site>.atlassian.net.`);
  }

  if (parsed.protocol !== 'https:') {
    throw new Error('Jira Cloud site URL must use HTTPS (https://<site>.atlassian.net).');
  }

  if (parsed.username || parsed.password) {
    throw new Error('Site URL must not include embedded credentials.');
  }

  if (parsed.port) {
    throw new Error('Jira Cloud site URL must not specify a custom port.');
  }

  const host = parsed.hostname.toLowerCase();
  const suffix = '.atlassian.net';
  if (!host.endsWith(suffix)) {
    throw new Error(
      `Unsupported host "${host}". Q Brief supports Jira Cloud sites (*.atlassian.net).`,
    );
  }

  const subdomain = host.slice(0, -suffix.length);
  if (!subdomain || subdomain.includes('.') || !SUBDOMAIN_RE.test(subdomain)) {
    throw new Error(
      `Invalid Atlassian Cloud hostname "${host}". Expected https://<site>.atlassian.net.`,
    );
  }

  return `https://${subdomain}${suffix}`;
}

/**
 * Returns whether a Jira Space (project) is enabled.
 * Empty/unconfigured spaces list or unknown project keys default to enabled (`true`).
 */
export function isSpaceEnabled(
  spaces: readonly SpaceConfig[] | undefined,
  projectKey: string,
): boolean {
  if (!spaces || spaces.length === 0) {
    return true;
  }
  const normalizedKey = projectKey.trim().toUpperCase();
  if (!normalizedKey) {
    return true;
  }
  const match = spaces.find((s) => s.key.trim().toUpperCase() === normalizedKey);
  return match ? match.enabled : true;
}

/**
 * Filters a list of issues to only those belonging to enabled Jira Spaces.
 */
export function filterIssuesByEnabledSpaces(
  issues: readonly IssueSummary[],
  spaces: readonly SpaceConfig[] | undefined,
): IssueSummary[] {
  if (!spaces || spaces.length === 0) {
    return [...issues];
  }
  const enabledByKey = new Map<string, boolean>();
  for (const space of spaces) {
    const key = space.key.trim().toUpperCase();
    if (key && !enabledByKey.has(key)) {
      enabledByKey.set(key, space.enabled);
    }
  }
  return issues.filter((issue) => {
    const key = issue.projectKey.trim().toUpperCase();
    if (!key) {
      return true;
    }
    return enabledByKey.get(key) !== false;
  });
}

/**
 * Validates, deduplicates, and normalizes an untrusted/stored spaces array into compact SpaceConfig[].
 * Omits `avatarUrl` so `SyncStorageSchema.spaces` stays well below Chrome's 8KB sync item quota.
 */
export function sanitizeSpaces(rawSpaces: unknown): SpaceConfig[] {
  if (!Array.isArray(rawSpaces)) {
    return [];
  }
  const seenKeys = new Set<string>();
  const normalized: SpaceConfig[] = [];
  for (const entry of rawSpaces) {
    if (!entry || typeof entry !== 'object') {
      continue;
    }
    const candidate = entry as Partial<SpaceConfig>;
    const id = typeof candidate.id === 'string' ? candidate.id.trim() : '';
    const key = typeof candidate.key === 'string' ? candidate.key.trim().toUpperCase() : '';
    const name = typeof candidate.name === 'string' ? candidate.name.trim() : '';
    if (!id || !key || !name || seenKeys.has(key)) {
      continue;
    }
    seenKeys.add(key);

    const projectTypeKey =
      typeof candidate.projectTypeKey === 'string' && candidate.projectTypeKey.trim()
        ? candidate.projectTypeKey.trim()
        : undefined;

    normalized.push({
      id,
      key,
      name,
      ...(projectTypeKey ? { projectTypeKey } : {}),
      enabled: typeof candidate.enabled === 'boolean' ? candidate.enabled : true,
    });
  }
  return normalized;
}

/**
 * Merges newly discovered Jira Spaces with existing user preferences.
 * Preserves `enabled` by case-insensitive `key`, defaults new spaces to `enabled: true`,
 * normalizes `key` to uppercase, omits `avatarUrl` to stay compact in chrome.storage.sync,
 * deduplicates by key, and sorts by `name` (case-insensitive).
 */
export function mergeDiscoveredSpaces(
  existing: readonly SpaceConfig[] | undefined,
  discovered: readonly Omit<SpaceConfig, 'enabled'>[],
): SpaceConfig[] {
  const existingEnabledByKey = new Map<string, boolean>();
  if (existing) {
    for (const space of existing) {
      const key = space.key.trim().toUpperCase();
      if (key && !existingEnabledByKey.has(key)) {
        existingEnabledByKey.set(key, space.enabled);
      }
    }
  }

  const seenKeys = new Set<string>();
  const merged: SpaceConfig[] = [];

  for (const item of discovered) {
    const key = item.key.trim().toUpperCase();
    const id = item.id.trim();
    const name = item.name.trim();
    if (!key || !id || !name || seenKeys.has(key)) {
      continue;
    }
    seenKeys.add(key);

    const projectTypeKey = item.projectTypeKey?.trim();

    merged.push({
      id,
      key,
      name,
      ...(projectTypeKey ? { projectTypeKey } : {}),
      enabled: existingEnabledByKey.get(key) ?? true,
    });
  }

  merged.sort(
    (a, b) =>
      a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }) ||
      a.key.localeCompare(b.key),
  );

  return merged;
}

const CUSTOM_FIELD_ID_RE = /^customfield_\d+$/;
const VALID_CUSTOM_FIELD_KINDS = new Set<CustomFieldKind>([
  'text',
  'select',
  'multiselect',
  'user',
  'date',
  'number',
  'assets',
  'other',
]);
const MAX_CUSTOM_FIELDS = 40;
const MAX_ASSET_LABELS = 5000;

export function isValidCustomFieldId(id: string): boolean {
  return CUSTOM_FIELD_ID_RE.test(id.trim());
}

/**
 * Normalizes an Assets object identifier (bare "12345", "workspaceId:12345", or "SCHEMA-12345")
 * into its compact objectId key so cached and imported lookup maps match consistently.
 */
export function normalizeAssetObjectId(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  const colonIdx = trimmed.lastIndexOf(':');
  if (colonIdx !== -1) {
    const afterColon = trimmed.slice(colonIdx + 1).trim();
    if (afterColon) return afterColon;
  }
  const dashMatch = /^[A-Z][A-Z0-9_]*-(\d+)$/i.exec(trimmed);
  if (dashMatch) {
    return dashMatch[1];
  }
  return trimmed;
}

/**
 * Validates, deduplicates, and normalizes stored or imported custom field definitions.
 */
export function sanitizeCustomFields(raw: unknown): CustomFieldConfig[] {
  if (!Array.isArray(raw)) {
    return [];
  }
  const seenIds = new Set<string>();
  const result: CustomFieldConfig[] = [];

  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') {
      continue;
    }
    const candidate = entry as Partial<CustomFieldConfig>;
    const id = typeof candidate.id === 'string' ? candidate.id.trim() : '';
    if (!CUSTOM_FIELD_ID_RE.test(id) || seenIds.has(id)) {
      continue;
    }
    seenIds.add(id);

    const rawLabel = typeof candidate.label === 'string' ? candidate.label.trim() : '';
    const label = (rawLabel || id).slice(0, 80);
    const kind: CustomFieldKind =
      typeof candidate.kind === 'string' && VALID_CUSTOM_FIELD_KINDS.has(candidate.kind as CustomFieldKind)
        ? (candidate.kind as CustomFieldKind)
        : 'other';

    result.push({
      id,
      label,
      kind,
      enabled: typeof candidate.enabled === 'boolean' ? candidate.enabled : true,
      showInList: typeof candidate.showInList === 'boolean' ? candidate.showInList : false,
    });

    if (result.length >= MAX_CUSTOM_FIELDS) {
      break;
    }
  }

  return result;
}

/**
 * Merges incoming custom field definitions into existing ones.
 * Existing fields keep their user-edited label and toggles unless overwriteExisting is true.
 */
export function mergeCustomFields(
  existing: readonly CustomFieldConfig[] | undefined,
  incoming: readonly CustomFieldConfig[],
  overwriteExisting = false,
): CustomFieldConfig[] {
  const byId = new Map<string, CustomFieldConfig>();
  for (const field of sanitizeCustomFields(existing ?? [])) {
    byId.set(field.id, field);
  }
  for (const field of sanitizeCustomFields(incoming)) {
    if (!byId.has(field.id) || overwriteExisting) {
      byId.set(field.id, field);
    }
  }
  return Array.from(byId.values()).slice(0, MAX_CUSTOM_FIELDS);
}

/**
 * Validates and normalizes an Assets objectId -> label dictionary.
 */
export function sanitizeAssetLabels(raw: unknown): Record<string, string> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {};
  }
  const normalized: Record<string, string> = {};
  let count = 0;
  for (const [rawKey, rawVal] of Object.entries(raw as Record<string, unknown>)) {
    if (count >= MAX_ASSET_LABELS) break;
    if (typeof rawVal !== 'string') continue;
    const key = normalizeAssetObjectId(rawKey);
    const label = rawVal.trim().slice(0, 160);
    if (!key || !label) continue;
    normalized[key] = label;
    count += 1;
  }
  return normalized;
}

/**
 * Merges incoming Assets labels into an existing dictionary, keeping total size bounded.
 */
export function mergeAssetLabels(
  existing: Record<string, string> | undefined,
  incoming: Record<string, string>,
): Record<string, string> {
  const merged = {
    ...sanitizeAssetLabels(existing ?? {}),
    ...sanitizeAssetLabels(incoming),
  };
  const keys = Object.keys(merged);
  if (keys.length <= MAX_ASSET_LABELS) {
    return merged;
  }
  const trimmed: Record<string, string> = {};
  for (const key of keys.slice(keys.length - MAX_ASSET_LABELS)) {
    trimmed[key] = merged[key];
  }
  return trimmed;
}

/**
 * Validates and normalizes per-field Assets objectId lists (`customfield_XXXXX -> objectId[]`).
 */
export function sanitizeFieldAssetIds(raw: unknown): Record<string, string[]> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {};
  }
  const result: Record<string, string[]> = {};
  for (const [fieldId, list] of Object.entries(raw as Record<string, unknown>)) {
    if (!CUSTOM_FIELD_ID_RE.test(fieldId.trim()) || !Array.isArray(list)) {
      continue;
    }
    const seen = new Set<string>();
    const ids: string[] = [];
    for (const item of list) {
      if (typeof item !== 'string' && typeof item !== 'number') continue;
      const normalized = normalizeAssetObjectId(String(item));
      if (!normalized || seen.has(normalized)) continue;
      seen.add(normalized);
      ids.push(normalized);
      if (ids.length >= 2000) break;
    }
    if (ids.length > 0) {
      result[fieldId.trim()] = ids;
    }
  }
  return result;
}

/**
 * Normalizes untrusted or partial display visibility preferences,
 * filling in any missing keys with `DEFAULT_DISPLAY_OPTIONS`.
 */
export function sanitizeDisplayOptions(raw: unknown): DisplayOptions {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ...DEFAULT_DISPLAY_OPTIONS };
  }
  const src = raw as Partial<Record<keyof DisplayOptions, unknown>>;
  const pageSize =
    typeof src.pageSize === 'number' && Number.isFinite(src.pageSize)
      ? Math.min(100, Math.max(10, Math.round(src.pageSize)))
      : DEFAULT_PAGE_SIZE;
  return {
    showLabels: typeof src.showLabels === 'boolean' ? src.showLabels : DEFAULT_DISPLAY_OPTIONS.showLabels,
    showReporter:
      typeof src.showReporter === 'boolean' ? src.showReporter : DEFAULT_DISPLAY_OPTIONS.showReporter,
    showAssignee:
      typeof src.showAssignee === 'boolean' ? src.showAssignee : DEFAULT_DISPLAY_OPTIONS.showAssignee,
    showPriority:
      typeof src.showPriority === 'boolean' ? src.showPriority : DEFAULT_DISPLAY_OPTIONS.showPriority,
    showDates: typeof src.showDates === 'boolean' ? src.showDates : DEFAULT_DISPLAY_OPTIONS.showDates,
    showSlas: typeof src.showSlas === 'boolean' ? src.showSlas : DEFAULT_DISPLAY_OPTIONS.showSlas,
    showRelatedIssues:
      typeof src.showRelatedIssues === 'boolean'
        ? src.showRelatedIssues
        : DEFAULT_DISPLAY_OPTIONS.showRelatedIssues,
    showAttachments:
      typeof src.showAttachments === 'boolean'
        ? src.showAttachments
        : DEFAULT_DISPLAY_OPTIONS.showAttachments,
    listShowStatus:
      typeof src.listShowStatus === 'boolean'
        ? src.listShowStatus
        : DEFAULT_DISPLAY_OPTIONS.listShowStatus,
    listShowAssignee:
      typeof src.listShowAssignee === 'boolean'
        ? src.listShowAssignee
        : DEFAULT_DISPLAY_OPTIONS.listShowAssignee,
    listShowPriority:
      typeof src.listShowPriority === 'boolean'
        ? src.listShowPriority
        : DEFAULT_DISPLAY_OPTIONS.listShowPriority,
    listShowUpdated:
      typeof src.listShowUpdated === 'boolean'
        ? src.listShowUpdated
        : DEFAULT_DISPLAY_OPTIONS.listShowUpdated,
    pageSize,
  };
}

/**
 * Merges incoming per-field Assets objectId lists into existing ones without duplicates.
 */
export function mergeFieldAssetIds(
  existing: Record<string, string[]> | undefined,
  incoming: Record<string, string[]>,
): Record<string, string[]> {
  const base = sanitizeFieldAssetIds(existing ?? {});
  const next = sanitizeFieldAssetIds(incoming);
  for (const [fieldId, ids] of Object.entries(next)) {
    const merged = new Set([...(base[fieldId] ?? []), ...ids]);
    base[fieldId] = Array.from(merged).slice(0, 2000);
  }
  return base;
}
