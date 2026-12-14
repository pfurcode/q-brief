import {
  DEFAULT_LOCAL_STORAGE,
  DEFAULT_SYNC_STORAGE,
  LOCAL_STORAGE_KEY,
  SYNC_STORAGE_KEY,
  normalizeSiteUrl,
  sanitizeAssetLabels,
  sanitizeCustomFields,
  sanitizeDisplayOptions,
  sanitizeFieldAssetIds,
  sanitizeSpaces,
  type ApiTokenCredentials,
  type CustomFieldConfig,
  type LocalStorageSchema,
  type QueueConfig,
  type QueueSnapshot,
  type SiteConfig,
  type SpaceConfig,
  type SyncStorageSchema,
} from './schema.ts';

export const SYNC_CORE_KEY = 'qbrief_sync_core_v2';
export const SYNC_QUEUES_KEY = 'qbrief_sync_queues_v2';
export const SYNC_SPACES_KEY = 'qbrief_sync_spaces_v2';
export const SYNC_FIELDS_KEY = 'qbrief_sync_fields_v2';

export const SYNC_SHARD_KEYS = [
  SYNC_CORE_KEY,
  SYNC_QUEUES_KEY,
  SYNC_SPACES_KEY,
  SYNC_FIELDS_KEY,
] as const;

export const LOCAL_DRAFTS_KEY = 'qbrief_local_drafts_v2';
export const LOCAL_CREDS_KEY = 'qbrief_local_creds_v2';
export const LOCAL_SNAPSHOTS_KEY = 'qbrief_local_snapshots_v2';
export const LOCAL_ASSET_LABELS_KEY = 'qbrief_local_asset_labels_v2';
export const LOCAL_FIELD_ASSET_IDS_KEY = 'qbrief_local_field_asset_ids_v2';

const SAFE_WORKSPACE_ID_RE = /^[A-Za-z0-9_-]+$/;
const MAX_SYNC_SPACES_BYTES = 7_200;
const QUOTA_FALLBACK_MAX_ISSUES_PER_QUEUE = 200;

function isQuotaExceededError(error: unknown): boolean {
  if (!error) return false;
  const name = error instanceof Error ? error.name : '';
  const message = error instanceof Error ? error.message : String(error);
  return name === 'QuotaExceededError' || /quota|QUOTA_BYTES|exceeded/i.test(message);
}

function trimSnapshotsForQuota(
  snapshots: Record<string, QueueSnapshot>,
  maxIssuesPerQueue = QUOTA_FALLBACK_MAX_ISSUES_PER_QUEUE,
): Record<string, QueueSnapshot> {
  const trimmed: Record<string, QueueSnapshot> = {};
  for (const [queueId, snapshot] of Object.entries(snapshots)) {
    if (snapshot.issues.length > maxIssuesPerQueue) {
      trimmed[queueId] = {
        ...snapshot,
        issues: snapshot.issues.slice(0, maxIssuesPerQueue),
      };
    } else {
      trimmed[queueId] = snapshot;
    }
  }
  return trimmed;
}

const ALL_SYNC_READ_KEYS = [...SYNC_SHARD_KEYS, SYNC_STORAGE_KEY];
const ALL_LOCAL_READ_KEYS = [
  LOCAL_STORAGE_KEY,
  LOCAL_DRAFTS_KEY,
  LOCAL_SNAPSHOTS_KEY,
  LOCAL_ASSET_LABELS_KEY,
  LOCAL_FIELD_ASSET_IDS_KEY,
];

type SyncCorePayload = Omit<SyncStorageSchema, 'queues' | 'spaces' | 'customFields'>;

function createWriteQueue() {
  let chain: Promise<unknown> = Promise.resolve();
  return function enqueue<T>(task: () => Promise<T>): Promise<T> {
    const next = chain.then(task, task);
    chain = next.catch(() => undefined);
    return next;
  };
}

const enqueueSyncWrite = createWriteQueue();
const enqueueLocalWrite = createWriteQueue();
const enqueueDraftWrite = createWriteQueue();
const enqueueCredsWrite = createWriteQueue();

function shallowEqualRecord(
  a: Record<string, unknown> | undefined,
  b: Record<string, unknown> | undefined,
): boolean {
  const recA = a ?? {};
  const recB = b ?? {};
  const keysA = Object.keys(recA);
  const keysB = Object.keys(recB);
  if (keysA.length !== keysB.length) {
    return false;
  }
  for (const key of keysA) {
    if (recA[key] !== recB[key]) {
      return false;
    }
  }
  return true;
}

function sanitizeSiteConfig(raw: SiteConfig | null | undefined): SiteConfig | null {
  if (!raw || typeof raw !== 'object' || typeof raw.baseUrl !== 'string') {
    return null;
  }
  try {
    const normalizedBaseUrl = normalizeSiteUrl(raw.baseUrl);
    const id = typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : normalizedBaseUrl;
    const authMode = raw.authMode === 'api_token' ? 'api_token' : 'session';
    return { id, baseUrl: normalizedBaseUrl, authMode };
  } catch {
    return null;
  }
}

function mergeSyncConfig(raw: Partial<SyncStorageSchema> | undefined): SyncStorageSchema {
  return {
    schemaVersion: 1,
    site: raw?.site ? sanitizeSiteConfig(raw.site) : DEFAULT_SYNC_STORAGE.site,
    queues: Array.isArray(raw?.queues) ? raw.queues.map((q) => ({ ...q })) : [],
    spaces: sanitizeSpaces(raw?.spaces),
    customFields: sanitizeCustomFields(raw?.customFields),
    polling: {
      ...DEFAULT_SYNC_STORAGE.polling,
      ...(raw?.polling ?? {}),
    },
    workHours: {
      ...DEFAULT_SYNC_STORAGE.workHours,
      ...(raw?.workHours ?? {}),
      days: Array.isArray(raw?.workHours?.days)
        ? [...raw.workHours.days]
        : [...DEFAULT_SYNC_STORAGE.workHours.days],
    },
    notifications: {
      ...DEFAULT_SYNC_STORAGE.notifications,
      ...(raw?.notifications ?? {}),
    },
    ui: {
      ...DEFAULT_SYNC_STORAGE.ui,
      ...(raw?.ui ?? {}),
      display: sanitizeDisplayOptions(raw?.ui?.display),
    },
  };
}

function mergeLocalState(raw: Partial<LocalStorageSchema> | undefined): LocalStorageSchema {
  const rawWsId =
    typeof raw?.assetsWorkspaceId === 'string' ? raw.assetsWorkspaceId.trim() : '';
  return {
    schemaVersion: 1,
    credentials: {},
    currentUser: raw?.currentUser ? { ...raw.currentUser } : null,
    snapshots: raw?.snapshots ? { ...raw.snapshots } : {},
    unreadKeys: Array.isArray(raw?.unreadKeys) ? [...raw.unreadKeys] : [],
    commentDrafts:
      raw?.commentDrafts && typeof raw.commentDrafts === 'object'
        ? { ...raw.commentDrafts }
        : {},
    assetLabels: sanitizeAssetLabels(raw?.assetLabels),
    fieldAssetIds: sanitizeFieldAssetIds(raw?.fieldAssetIds),
    assetsWorkspaceId: rawWsId && SAFE_WORKSPACE_ID_RE.test(rawWsId) ? rawWsId : null,
    assetsLookupForbidden: raw?.assetsLookupForbidden === true,
    syncState: {
      ...DEFAULT_LOCAL_STORAGE.syncState,
      ...(raw?.syncState ?? {}),
    },
  };
}

function assembleSyncFromStorage(result: Record<string, unknown>): SyncStorageSchema {
  const legacy = result[SYNC_STORAGE_KEY] as Partial<SyncStorageSchema> | undefined;
  const hasShards =
    result[SYNC_CORE_KEY] !== undefined ||
    result[SYNC_QUEUES_KEY] !== undefined ||
    result[SYNC_SPACES_KEY] !== undefined ||
    result[SYNC_FIELDS_KEY] !== undefined;

  if (!hasShards) {
    return mergeSyncConfig(legacy);
  }

  const core = result[SYNC_CORE_KEY] as Partial<SyncCorePayload> | undefined;
  const queues = result[SYNC_QUEUES_KEY] as QueueConfig[] | undefined;
  const spaces = result[SYNC_SPACES_KEY] as SpaceConfig[] | undefined;
  const customFields = result[SYNC_FIELDS_KEY] as CustomFieldConfig[] | undefined;

  return mergeSyncConfig({
    ...(legacy ?? {}),
    ...(core ?? {}),
    ...(queues !== undefined ? { queues } : {}),
    ...(spaces !== undefined ? { spaces } : {}),
    ...(customFields !== undefined ? { customFields } : {}),
  });
}

const utf8Encoder = new TextEncoder();

function utf8ByteLength(value: string): number {
  return utf8Encoder.encode(value).byteLength;
}

function capSpacesForSyncQuota(spaces: SpaceConfig[]): SpaceConfig[] {
  if (utf8ByteLength(JSON.stringify(spaces)) <= MAX_SYNC_SPACES_BYTES) {
    return spaces;
  }
  // Keep disabled spaces first (enabled is the default) so filtering preferences survive quota limits.
  const disabled = spaces.filter((s) => !s.enabled);
  const kept: SpaceConfig[] = [];
  let bytes = 2; // "[]"
  for (const space of disabled) {
    const entryBytes = utf8ByteLength(JSON.stringify(space)) + 1;
    if (bytes + entryBytes > MAX_SYNC_SPACES_BYTES) break;
    kept.push(space);
    bytes += entryBytes;
  }
  return kept;
}

function splitSyncIntoShards(config: SyncStorageSchema): Record<string, unknown> {
  const { queues, spaces, customFields, ...core } = config;
  return {
    [SYNC_CORE_KEY]: core,
    [SYNC_QUEUES_KEY]: queues,
    [SYNC_SPACES_KEY]: capSpacesForSyncQuota(spaces),
    [SYNC_FIELDS_KEY]: customFields,
  };
}

async function writeSyncShards(
  next: SyncStorageSchema,
  prev?: SyncStorageSchema,
  hadLegacy?: boolean,
): Promise<void> {
  const merged = mergeSyncConfig(next);
  const nextShards = splitSyncIntoShards(merged);

  let toWrite: Record<string, unknown> = nextShards;
  if (prev && !hadLegacy) {
    const prevShards = splitSyncIntoShards(prev);
    const diff: Record<string, unknown> = {};
    for (const key of SYNC_SHARD_KEYS) {
      if (JSON.stringify(prevShards[key]) !== JSON.stringify(nextShards[key])) {
        diff[key] = nextShards[key];
      }
    }
    toWrite = diff;
  }

  if (Object.keys(toWrite).length > 0) {
    await chrome.storage.sync.set(toWrite);
  }
  if (hadLegacy !== false && typeof chrome.storage.sync.remove === 'function') {
    try {
      await chrome.storage.sync.remove(SYNC_STORAGE_KEY);
    } catch {
      // Ignore cleanup errors on legacy key
    }
  }
}

export function isSyncStorageChange(
  changes: Record<string, chrome.storage.StorageChange>,
): boolean {
  return ALL_SYNC_READ_KEYS.some((key) => key in changes);
}

export function isLocalStorageChange(
  changes: Record<string, chrome.storage.StorageChange>,
): boolean {
  return ALL_LOCAL_READ_KEYS.some((key) => key in changes);
}

export function extractChangedPollIntervals(
  changes: Record<string, chrome.storage.StorageChange>,
): { prevInterval?: number; nextInterval?: number } {
  const targetChange = changes[SYNC_CORE_KEY] ?? changes[SYNC_STORAGE_KEY];
  if (!targetChange) {
    return {};
  }
  const prevInterval = (
    targetChange.oldValue as { polling?: { intervalMinutes?: number } } | undefined
  )?.polling?.intervalMinutes;
  const nextInterval = (
    targetChange.newValue as { polling?: { intervalMinutes?: number } } | undefined
  )?.polling?.intervalMinutes;
  return { prevInterval, nextInterval };
}

export async function getSyncConfig(): Promise<SyncStorageSchema> {
  const result = (await chrome.storage.sync.get(ALL_SYNC_READ_KEYS)) as Record<string, unknown>;
  return assembleSyncFromStorage(result);
}

export async function setSyncConfig(next: SyncStorageSchema): Promise<void> {
  await enqueueSyncWrite(async () => {
    await writeSyncShards(next);
  });
}

export async function updateSyncConfig(
  updater: (prev: SyncStorageSchema) => SyncStorageSchema,
): Promise<SyncStorageSchema> {
  return enqueueSyncWrite(async () => {
    const rawResult = (await chrome.storage.sync.get(ALL_SYNC_READ_KEYS)) as Record<
      string,
      unknown
    >;
    const hadLegacy = rawResult[SYNC_STORAGE_KEY] !== undefined;
    const prev = assembleSyncFromStorage(rawResult);
    const updated = updater(prev);
    const siteChanged =
      prev.site?.id !== updated.site?.id || prev.site?.baseUrl !== updated.site?.baseUrl;
    const shouldResetSpaces =
      siteChanged && (updated.site === null || updated.spaces === prev.spaces);
    const next = mergeSyncConfig(shouldResetSpaces ? { ...updated, spaces: [] } : updated);
    await writeSyncShards(next, prev, hadLegacy);
    return next;
  });
}

function assembleLocalFromStorage(result: Record<string, unknown>): LocalStorageSchema {
  const base = result[LOCAL_STORAGE_KEY] as Partial<LocalStorageSchema> | undefined;
  const splitDrafts = result[LOCAL_DRAFTS_KEY] as Record<string, string> | undefined;
  const splitSnapshots = result[LOCAL_SNAPSHOTS_KEY] as Record<string, QueueSnapshot> | undefined;
  const splitAssetLabels = result[LOCAL_ASSET_LABELS_KEY] as Record<string, string> | undefined;
  const splitFieldAssetIds = result[LOCAL_FIELD_ASSET_IDS_KEY] as
    | Record<string, string[]>
    | undefined;

  return mergeLocalState({
    ...(base ?? {}),
    ...(splitDrafts !== undefined ? { commentDrafts: splitDrafts } : {}),
    ...(splitSnapshots !== undefined ? { snapshots: splitSnapshots } : {}),
    ...(splitAssetLabels !== undefined ? { assetLabels: splitAssetLabels } : {}),
    ...(splitFieldAssetIds !== undefined ? { fieldAssetIds: splitFieldAssetIds } : {}),
  });
}

export async function getLocalState(): Promise<LocalStorageSchema> {
  const result = (await chrome.storage.local.get(ALL_LOCAL_READ_KEYS)) as Record<string, unknown>;
  return assembleLocalFromStorage(result);
}

export async function setLocalState(next: LocalStorageSchema): Promise<void> {
  await enqueueLocalWrite(async () => {
    const merged = mergeLocalState(next);
    const { commentDrafts, snapshots, assetLabels, fieldAssetIds, ...rest } = merged;
    const payload = {
      [LOCAL_STORAGE_KEY]: {
        ...rest,
        commentDrafts: {},
        credentials: {},
        snapshots: {},
        assetLabels: {},
        fieldAssetIds: {},
      },
      [LOCAL_DRAFTS_KEY]: commentDrafts,
      [LOCAL_SNAPSHOTS_KEY]: snapshots,
      [LOCAL_ASSET_LABELS_KEY]: assetLabels,
      [LOCAL_FIELD_ASSET_IDS_KEY]: fieldAssetIds,
    };
    try {
      await chrome.storage.local.set(payload);
    } catch (error) {
      if (!isQuotaExceededError(error)) {
        throw error;
      }
      await chrome.storage.local.set({
        ...payload,
        [LOCAL_SNAPSHOTS_KEY]: trimSnapshotsForQuota(snapshots),
      });
    }
  });
}

export async function updateLocalState(
  updater: (prev: LocalStorageSchema) => LocalStorageSchema,
): Promise<LocalStorageSchema> {
  return enqueueLocalWrite(async () => {
    const rawResult = (await chrome.storage.local.get(ALL_LOCAL_READ_KEYS)) as Record<
      string,
      unknown
    >;
    const hasSplitDrafts = rawResult[LOCAL_DRAFTS_KEY] !== undefined;
    const hasSplitSnapshots = rawResult[LOCAL_SNAPSHOTS_KEY] !== undefined;
    const hasSplitAssetLabels = rawResult[LOCAL_ASSET_LABELS_KEY] !== undefined;
    const hasSplitFieldAssetIds = rawResult[LOCAL_FIELD_ASSET_IDS_KEY] !== undefined;

    const prev = assembleLocalFromStorage(rawResult);
    const updated = updater(prev);
    const next: LocalStorageSchema = {
      ...mergeLocalState({
        ...updated,
        // Skip re-sanitizing huge dictionaries when the updater kept the same reference
        assetLabels: updated.assetLabels === prev.assetLabels ? {} : updated.assetLabels,
        fieldAssetIds: updated.fieldAssetIds === prev.fieldAssetIds ? {} : updated.fieldAssetIds,
      }),
      assetLabels:
        updated.assetLabels === prev.assetLabels
          ? prev.assetLabels
          : sanitizeAssetLabels(updated.assetLabels),
      fieldAssetIds:
        updated.fieldAssetIds === prev.fieldAssetIds
          ? prev.fieldAssetIds
          : sanitizeFieldAssetIds(updated.fieldAssetIds),
    };

    const { commentDrafts, snapshots, assetLabels, fieldAssetIds, ...rest } = next;
    const prevBase = {
      currentUser: prev.currentUser,
      unreadKeys: prev.unreadKeys,
      assetsWorkspaceId: prev.assetsWorkspaceId,
      assetsLookupForbidden: prev.assetsLookupForbidden,
      syncState: prev.syncState,
    };
    const nextBase = {
      currentUser: rest.currentUser,
      unreadKeys: rest.unreadKeys,
      assetsWorkspaceId: rest.assetsWorkspaceId,
      assetsLookupForbidden: rest.assetsLookupForbidden,
      syncState: rest.syncState,
    };

    const payload: Record<string, unknown> = {};
    const needsLegacyMigration =
      (!hasSplitSnapshots && Object.keys(snapshots).length > 0) ||
      (!hasSplitAssetLabels && Object.keys(assetLabels).length > 0) ||
      (!hasSplitFieldAssetIds && Object.keys(fieldAssetIds).length > 0) ||
      (!hasSplitDrafts && Object.keys(commentDrafts).length > 0);

    if (needsLegacyMigration || JSON.stringify(prevBase) !== JSON.stringify(nextBase)) {
      payload[LOCAL_STORAGE_KEY] = {
        ...rest,
        commentDrafts: {},
        credentials: {},
        snapshots: {},
        assetLabels: {},
        fieldAssetIds: {},
      };
    }

    const draftsChanged = !shallowEqualRecord(prev.commentDrafts, commentDrafts);
    const snapshotsChanged = updated.snapshots !== prev.snapshots;
    const assetLabelsChanged = updated.assetLabels !== prev.assetLabels;
    const fieldAssetIdsChanged = updated.fieldAssetIds !== prev.fieldAssetIds;

    if (draftsChanged || (!hasSplitDrafts && Object.keys(commentDrafts).length > 0)) {
      payload[LOCAL_DRAFTS_KEY] = commentDrafts;
    }
    if (snapshotsChanged || (!hasSplitSnapshots && Object.keys(snapshots).length > 0)) {
      payload[LOCAL_SNAPSHOTS_KEY] = snapshots;
    }
    if (assetLabelsChanged || (!hasSplitAssetLabels && Object.keys(assetLabels).length > 0)) {
      payload[LOCAL_ASSET_LABELS_KEY] = assetLabels;
    }
    if (fieldAssetIdsChanged || (!hasSplitFieldAssetIds && Object.keys(fieldAssetIds).length > 0)) {
      payload[LOCAL_FIELD_ASSET_IDS_KEY] = fieldAssetIds;
    }

    if (Object.keys(payload).length > 0) {
      try {
        await chrome.storage.local.set(payload);
      } catch (error) {
        if (!isQuotaExceededError(error)) {
          throw error;
        }
        const trimmedSnapshots = trimSnapshotsForQuota(snapshots);
        await chrome.storage.local.set({
          ...payload,
          [LOCAL_SNAPSHOTS_KEY]: trimmedSnapshots,
        });
        return { ...next, snapshots: trimmedSnapshots };
      }
    }
    return next;
  });
}

export async function getSiteCredentials(
  siteId: string,
): Promise<ApiTokenCredentials | undefined> {
  const result = (await chrome.storage.local.get([LOCAL_CREDS_KEY, LOCAL_STORAGE_KEY])) as Record<
    string,
    unknown
  >;
  const splitCreds = result[LOCAL_CREDS_KEY] as Record<string, ApiTokenCredentials> | undefined;
  if (splitCreds !== undefined) {
    return splitCreds[siteId];
  }
  const legacy = result[LOCAL_STORAGE_KEY] as Partial<LocalStorageSchema> | undefined;
  return legacy?.credentials?.[siteId];
}

export async function setSiteCredentials(
  siteId: string,
  creds: ApiTokenCredentials | null,
): Promise<void> {
  await enqueueCredsWrite(async () => {
    const result = (await chrome.storage.local.get([LOCAL_CREDS_KEY, LOCAL_STORAGE_KEY])) as Record<
      string,
      unknown
    >;
    const legacy = result[LOCAL_STORAGE_KEY] as Partial<LocalStorageSchema> | undefined;
    const current = (result[LOCAL_CREDS_KEY] ?? legacy?.credentials ?? {}) as Record<
      string,
      ApiTokenCredentials
    >;
    const nextCreds = { ...current };
    if (creds === null) {
      delete nextCreds[siteId];
    } else {
      nextCreds[siteId] = { email: creds.email, token: creds.token };
    }
    await chrome.storage.local.set({ [LOCAL_CREDS_KEY]: nextCreds });
  });
}

export async function setCommentDraft(issueKey: string, text: string): Promise<void> {
  await enqueueDraftWrite(async () => {
    const result = (await chrome.storage.local.get([LOCAL_DRAFTS_KEY, LOCAL_STORAGE_KEY])) as Record<
      string,
      unknown
    >;
    const legacy = result[LOCAL_STORAGE_KEY] as Partial<LocalStorageSchema> | undefined;
    const current = (result[LOCAL_DRAFTS_KEY] ?? legacy?.commentDrafts ?? {}) as Record<
      string,
      string
    >;
    const drafts = { ...current };
    if (!text.trim()) {
      if (!(issueKey in drafts)) {
        return;
      }
      delete drafts[issueKey];
    } else {
      drafts[issueKey] = text;
      const keys = Object.keys(drafts);
      if (keys.length > 30) {
        for (const oldKey of keys.slice(0, keys.length - 30)) {
          delete drafts[oldKey];
        }
      }
    }
    await chrome.storage.local.set({ [LOCAL_DRAFTS_KEY]: drafts });
  });
}

export function subscribeStorage(
  onSyncChange?: (next: SyncStorageSchema) => void,
  onLocalChange?: (next: LocalStorageSchema) => void,
): () => void {
  const listener = (
    changes: Record<string, chrome.storage.StorageChange>,
    areaName: string,
  ): void => {
    if (areaName === 'sync' && onSyncChange && isSyncStorageChange(changes)) {
      void (async () => {
        try {
          onSyncChange(await getSyncConfig());
        } catch {
          // Ignore transient read errors during teardown
        }
      })();
    }
    if (areaName === 'local' && onLocalChange && isLocalStorageChange(changes)) {
      void (async () => {
        try {
          onLocalChange(await getLocalState());
        } catch {
          // Ignore transient read errors during teardown
        }
      })();
    }
  };

  chrome.storage.onChanged.addListener(listener);
  return () => {
    chrome.storage.onChanged.removeListener(listener);
  };
}
