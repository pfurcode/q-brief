import { ApiError } from '../core/api/client.ts';
import { getApproximateCount, searchJql } from '../core/api/jira.ts';
import { fetchJsmQueueIssues } from '../core/api/jsm.ts';
import { isWithinWorkHours } from '../core/schedule/workHours.ts';
import {
  getLocalState,
  getSiteCredentials,
  getSyncConfig,
  updateLocalState,
} from '../core/storage/repo.ts';
import {
  isSpaceEnabled,
  mergeAssetLabels,
  type ApiTokenCredentials,
  type CustomFieldConfig,
  type IssueSummary,
  type QueueConfig,
  type QueueSnapshot,
  type SiteConfig,
  type SyncRuntimeState,
} from '../core/storage/schema.ts';
import { applyBadge } from './badge.ts';
import { registerContextMenus } from './context-menus.ts';
import { computePollNotifications, dispatchPollNotifications } from './notifier.ts';

export const POLL_ALARM_NAME = 'qbrief-poll';
export const BACKOFF_ALARM_NAME = 'qbrief-backoff';
export const MAX_FETCHED_ISSUES_PER_QUEUE = 1000;
const POLL_LOCK_KEY = 'qbrief_poll_lock_v1';
const POLL_LOCK_TTL_MS = 2 * 60_000;

interface PollLockRecord {
  startedAt: number;
}

async function tryAcquirePollLock(): Promise<boolean> {
  const sessionStorage = chrome?.storage?.session;
  if (!sessionStorage?.get || !sessionStorage?.set) {
    return true;
  }
  try {
    const result = (await sessionStorage.get(POLL_LOCK_KEY)) as Record<string, unknown>;
    const existing = result[POLL_LOCK_KEY] as PollLockRecord | undefined;
    if (existing && typeof existing.startedAt === 'number') {
      if (Date.now() - existing.startedAt < POLL_LOCK_TTL_MS) {
        return false;
      }
    }
    await sessionStorage.set({ [POLL_LOCK_KEY]: { startedAt: Date.now() } satisfies PollLockRecord });
    return true;
  } catch {
    return true;
  }
}

async function releasePollLock(): Promise<void> {
  const sessionStorage = chrome?.storage?.session;
  if (!sessionStorage?.remove) {
    return;
  }
  try {
    await sessionStorage.remove(POLL_LOCK_KEY);
  } catch {
    // Ignore session cleanup errors
  }
}

export async function recoverStaleSyncingState(): Promise<void> {
  const local = await getLocalState();
  if (local.syncState.status !== 'syncing') {
    return;
  }
  const sessionStorage = chrome?.storage?.session;
  if (sessionStorage?.get) {
    try {
      const result = (await sessionStorage.get(POLL_LOCK_KEY)) as Record<string, unknown>;
      const existing = result[POLL_LOCK_KEY] as PollLockRecord | undefined;
      if (existing && Date.now() - existing.startedAt < POLL_LOCK_TTL_MS) {
        return;
      }
    } catch {
      // Proceed with recovery
    }
  }
  await updateLocalState((prev) =>
    prev.syncState.status === 'syncing'
      ? { ...prev, syncState: { ...prev.syncState, status: 'idle' } }
      : prev,
  );
}

const MIN_POLL_MINUTES = 1;
const MAX_POLL_MINUTES = 15;
const DEFAULT_POLL_MINUTES = 3;

const MIN_BACKOFF_MS = 5_000;
const BASE_BACKOFF_MS = 30_000;
const MAX_BACKOFF_MS = 15 * 60_000;

const POLL_CONCURRENCY = 2;

export function computeBackoffMs(consecutiveErrors: number, retryAfterMs?: number): number {
  if (retryAfterMs !== undefined && Number.isFinite(retryAfterMs)) {
    return Math.min(MAX_BACKOFF_MS, Math.max(MIN_BACKOFF_MS, Math.round(retryAfterMs)));
  }

  const n = Math.max(1, Math.floor(consecutiveErrors));
  const exponential = BASE_BACKOFF_MS * 2 ** (n - 1);
  return Math.min(MAX_BACKOFF_MS, exponential);
}

export async function syncPollAlarm(intervalMinutes: number): Promise<void> {
  const numeric = Number.isFinite(intervalMinutes) ? intervalMinutes : DEFAULT_POLL_MINUTES;
  const clamped = Math.min(MAX_POLL_MINUTES, Math.max(MIN_POLL_MINUTES, numeric));

  await chrome.alarms.clear(POLL_ALARM_NAME);
  await chrome.alarms.create(POLL_ALARM_NAME, {
    periodInMinutes: clamped,
  });
}

async function runWithConcurrency<T, R>(
  items: T[],
  concurrency: number,
  worker: (item: T) => Promise<R>,
): Promise<R[]> {
  if (items.length === 0) {
    return [];
  }

  const results = new Array<R>(items.length);
  let nextIndex = 0;

  const runner = async (): Promise<void> => {
    while (nextIndex < items.length) {
      const currentIndex = nextIndex;
      nextIndex += 1;
      results[currentIndex] = await worker(items[currentIndex]);
    }
  };

  const workerCount = Math.min(concurrency, items.length);
  await Promise.all(Array.from({ length: workerCount }, () => runner()));
  return results;
}

export function isPollableQueue(queue: QueueConfig): boolean {
  if (!queue.enabled) {
    return false;
  }
  if (queue.kind === 'jql') {
    return typeof queue.jql === 'string' && queue.jql.trim().length > 0;
  }
  if (queue.kind === 'jsm_queue') {
    return (
      typeof queue.serviceDeskId === 'string' &&
      queue.serviceDeskId.trim().length > 0 &&
      typeof queue.jsmQueueId === 'string' &&
      queue.jsmQueueId.trim().length > 0
    );
  }
  return false;
}

export interface PollSingleQueueCustomFieldsOptions {
  customFields?: readonly CustomFieldConfig[];
  assetLabels?: Record<string, string>;
  cachedWorkspaceId?: string | null;
  onResolvedAssets?: (resolved: Record<string, string>, workspaceId: string | null) => void;
}

export async function pollSingleQueue(
  site: SiteConfig,
  queue: QueueConfig,
  credentials?: ApiTokenCredentials,
  fetchImpl?: typeof fetch,
  cfOptions?: PollSingleQueueCustomFieldsOptions,
): Promise<QueueSnapshot> {
  if (queue.kind === 'jsm_queue') {
    if (!queue.serviceDeskId || !queue.jsmQueueId) {
      throw new ApiError(
        'VALIDATION_ERROR',
        `JSM queue "${queue.name}" is missing serviceDeskId or jsmQueueId.`,
      );
    }

    const MAX_JSM_PAGES = 25;
    const seenKeys = new Set<string>();
    const issues: IssueSummary[] = [];
    let start = 0;
    let lastReportedTotal = 0;
    let nextOffsetToken: string | undefined;

    for (
      let pageIndex = 0;
      pageIndex < MAX_JSM_PAGES && issues.length < MAX_FETCHED_ISSUES_PER_QUEUE;
      pageIndex += 1
    ) {
      const page = await fetchJsmQueueIssues(site, queue.serviceDeskId, queue.jsmQueueId, {
        start,
        limit: 50,
        credentials,
        ...(fetchImpl ? { fetchImpl } : {}),
        ...(cfOptions?.customFields ? { customFields: cfOptions.customFields } : {}),
        ...(cfOptions?.assetLabels ? { assetLabels: cfOptions.assetLabels } : {}),
        ...(cfOptions?.cachedWorkspaceId !== undefined
          ? { cachedWorkspaceId: cfOptions.cachedWorkspaceId }
          : {}),
        ...(cfOptions?.onResolvedAssets ? { onResolvedAssets: cfOptions.onResolvedAssets } : {}),
      });

      lastReportedTotal = Math.max(lastReportedTotal, page.totalCount);

      let addedThisPage = 0;
      for (const issue of page.issues) {
        if (seenKeys.has(issue.key)) {
          continue;
        }
        seenKeys.add(issue.key);
        issues.push(issue);
        addedThisPage += 1;
        if (issues.length >= MAX_FETCHED_ISSUES_PER_QUEUE) {
          break;
        }
      }

      start += page.issues.length;

      if (page.isLastPage || page.issues.length === 0 || addedThisPage === 0) {
        nextOffsetToken = undefined;
        break;
      }

      if (issues.length >= MAX_FETCHED_ISSUES_PER_QUEUE || pageIndex + 1 >= MAX_JSM_PAGES) {
        nextOffsetToken = String(start);
        break;
      }
    }

    return {
      queueId: queue.id,
      fetchedAt: Date.now(),
      totalCount: Math.max(lastReportedTotal, issues.length),
      issues,
      ...(nextOffsetToken !== undefined ? { nextPageToken: nextOffsetToken } : {}),
    };
  }

  const MAX_JQL_PAGES = 15;
  const jql = queue.jql ?? '';
  const seenKeys = new Set<string>();
  const issues: IssueSummary[] = [];
  let cursor: string | undefined;
  let nextPageToken: string | undefined;

  for (
    let pageIndex = 0;
    pageIndex < MAX_JQL_PAGES && issues.length < MAX_FETCHED_ISSUES_PER_QUEUE;
    pageIndex += 1
  ) {
    const page = await searchJql(site, jql, {
      maxResults: 100,
      ...(cursor !== undefined ? { nextPageToken: cursor } : {}),
      credentials,
      ...(fetchImpl ? { fetchImpl } : {}),
      ...(cfOptions?.customFields ? { customFields: cfOptions.customFields } : {}),
      ...(cfOptions?.assetLabels ? { assetLabels: cfOptions.assetLabels } : {}),
      ...(cfOptions?.cachedWorkspaceId !== undefined
        ? { cachedWorkspaceId: cfOptions.cachedWorkspaceId }
        : {}),
      ...(cfOptions?.onResolvedAssets ? { onResolvedAssets: cfOptions.onResolvedAssets } : {}),
    });

    let addedThisPage = 0;
    for (const issue of page.issues) {
      if (seenKeys.has(issue.key)) {
        continue;
      }
      seenKeys.add(issue.key);
      issues.push(issue);
      addedThisPage += 1;
      if (issues.length >= MAX_FETCHED_ISSUES_PER_QUEUE) {
        break;
      }
    }

    const pageNextToken = page.isLast === true ? undefined : page.nextPageToken;
    if (!pageNextToken || page.issues.length === 0 || addedThisPage === 0) {
      nextPageToken = undefined;
      break;
    }

    if (issues.length >= MAX_FETCHED_ISSUES_PER_QUEUE || pageIndex + 1 >= MAX_JQL_PAGES) {
      nextPageToken = pageNextToken;
      break;
    }

    if (pageNextToken === cursor) {
      nextPageToken = undefined;
      break;
    }

    cursor = pageNextToken;
  }

  let totalCount = issues.length;
  if (nextPageToken) {
    try {
      const approx = await getApproximateCount(site, jql, credentials, fetchImpl);
      totalCount = Math.max(approx, issues.length);
    } catch {
      totalCount = issues.length;
    }
  }

  return {
    queueId: queue.id,
    fetchedAt: Date.now(),
    totalCount,
    issues,
    ...(nextPageToken !== undefined ? { nextPageToken } : {}),
  };
}

export async function runPollCycle(options?: {
  manual?: boolean;
  queueId?: string;
}): Promise<SyncRuntimeState> {
  const sync = await getSyncConfig();
  const local = await getLocalState();

  if (!sync.site) {
    const updated = await updateLocalState((prev) => ({
      ...prev,
      syncState: {
        status: 'idle',
        lastSyncAt: prev.syncState.lastSyncAt,
        backoffUntil: null,
        consecutiveErrors: 0,
      },
    }));
    await applyBadge(sync, updated);
    return updated.syncState;
  }

  const isManual = options?.manual === true;

  if (!isManual) {
    if (!isWithinWorkHours(sync.workHours)) {
      const updated = await updateLocalState((prev) => ({
        ...prev,
        syncState: {
          ...prev.syncState,
          status: 'paused_off_hours',
        },
      }));
      await applyBadge(sync, updated);
      return updated.syncState;
    }

    if (local.syncState.backoffUntil !== null && Date.now() < local.syncState.backoffUntil) {
      return local.syncState;
    }

    if (local.syncState.status === 'auth_required') {
      return local.syncState;
    }
  }

  const acquired = await tryAcquirePollLock();
  if (!acquired) {
    return local.syncState;
  }

  try {
    await updateLocalState((prev) => ({
      ...prev,
      syncState: {
        ...prev.syncState,
        status: 'syncing',
      },
    }));

    const targetQueues = sync.queues.filter(
      (q) => isPollableQueue(q) && (!options?.queueId || q.id === options.queueId),
    );

    const site = sync.site;
    const credentials =
      site.authMode === 'api_token' ? await getSiteCredentials(site.id) : undefined;

    let firstQueueError: unknown = null;
    const resolvedAssetLabels: Record<string, string> = {};
    let resolvedWorkspaceId: string | null = local.assetsWorkspaceId ?? null;
    const sharedAssetLabels = { ...local.assetLabels };

    const rawResults = await runWithConcurrency(targetQueues, POLL_CONCURRENCY, async (queue) => {
      try {
        return await pollSingleQueue(site, queue, credentials, undefined, {
          customFields: sync.customFields,
          assetLabels: sharedAssetLabels,
          cachedWorkspaceId: resolvedWorkspaceId,
          onResolvedAssets: (resolved, workspaceId) => {
            Object.assign(resolvedAssetLabels, resolved);
            Object.assign(sharedAssetLabels, resolved);
            if (workspaceId) {
              resolvedWorkspaceId = workspaceId;
            }
          },
        });
      } catch (err) {
        if (
          err instanceof ApiError &&
          (err.code === 'SESSION_EXPIRED' || err.code === 'RATE_LIMITED')
        ) {
          throw err;
        }
        if (firstQueueError === null) {
          firstQueueError = err;
        }
        console.warn(`[Q Brief] Queue "${queue.name}" poll failed:`, err);
        return null;
      }
    });

    const snapshots = rawResults.filter((s): s is QueueSnapshot => s !== null);
    if (snapshots.length === 0 && firstQueueError !== null) {
      throw firstQueueError;
    }

    let previousSnapshots: Record<string, QueueSnapshot> = {};

    const updated = await updateLocalState((prev) => {
      previousSnapshots = { ...prev.snapshots };
      const nextSnapshots = { ...prev.snapshots };
      const unreadSet = new Set(prev.unreadKeys);

      for (const snapshot of snapshots) {
        const previousSnapshot = prev.snapshots[snapshot.queueId];
        if (previousSnapshot) {
          const previousKeys = new Set(previousSnapshot.issues.map((issue) => issue.key));
          for (const issue of snapshot.issues) {
            if (!previousKeys.has(issue.key) && isSpaceEnabled(sync.spaces, issue.projectKey)) {
              unreadSet.add(issue.key);
            }
          }
        }
        nextSnapshots[snapshot.queueId] = snapshot;
      }

      // Prune orphaned snapshots & stale unread keys on full poll cycles
      if (!options?.queueId) {
        const validQueueIds = new Set(sync.queues.map((q) => q.id));
        for (const snapshotQueueId of Object.keys(nextSnapshots)) {
          if (!validQueueIds.has(snapshotQueueId)) {
            delete nextSnapshots[snapshotQueueId];
          }
        }
        const activeKeys = new Set<string>();
        for (const queue of sync.queues) {
          if (!queue.enabled) continue;
          const snap = nextSnapshots[queue.id];
          if (!snap) continue;
          for (const issue of snap.issues) {
            activeKeys.add(issue.key);
          }
        }
        for (const key of unreadSet) {
          if (!activeKeys.has(key)) {
            unreadSet.delete(key);
          }
        }
      }

      const hasNewAssets = Object.keys(resolvedAssetLabels).length > 0;
      return {
        ...prev,
        snapshots: nextSnapshots,
        unreadKeys: Array.from(unreadSet),
        ...(hasNewAssets
          ? { assetLabels: mergeAssetLabels(prev.assetLabels, resolvedAssetLabels) }
          : {}),
        ...(resolvedWorkspaceId && resolvedWorkspaceId !== prev.assetsWorkspaceId
          ? { assetsWorkspaceId: resolvedWorkspaceId }
          : {}),
        syncState: {
          status: 'idle',
          lastSyncAt: Date.now(),
          backoffUntil: null,
          consecutiveErrors: 0,
        },
      };
    });

    await chrome.alarms.clear(BACKOFF_ALARM_NAME);
    await Promise.all([applyBadge(sync, updated), registerContextMenus(sync, updated)]);

    if (!isManual) {
      try {
        const events = computePollNotifications({
          queues: sync.queues,
          previousSnapshots,
          nextSnapshots: updated.snapshots,
          config: sync.notifications,
          currentUserAccountId: updated.currentUser?.accountId,
          spaces: sync.spaces,
        });
        await dispatchPollNotifications(events, sync.notifications);
      } catch (err) {
        console.warn('[Q Brief] Failed to dispatch poll notifications:', err);
      }
    }

    return updated.syncState;
  } catch (error) {
    const now = Date.now();

    if (error instanceof ApiError && error.code === 'SESSION_EXPIRED') {
      const updated = await updateLocalState((prev) => ({
        ...prev,
        syncState: {
          ...prev.syncState,
          status: 'auth_required',
          backoffUntil: null,
          lastError: {
            code: error.code,
            message: error.message,
            at: now,
          },
        },
      }));
      await applyBadge(sync, updated);
      return updated.syncState;
    }

    if (error instanceof ApiError && error.code === 'RATE_LIMITED') {
      let scheduledUntil = now;
      const updated = await updateLocalState((prev) => {
        const consecutiveErrors = prev.syncState.consecutiveErrors + 1;
        const backoffMs = computeBackoffMs(consecutiveErrors, error.retryAfterMs);
        scheduledUntil = now + backoffMs;
        return {
          ...prev,
          syncState: {
            ...prev.syncState,
            status: 'rate_limited',
            consecutiveErrors,
            backoffUntil: scheduledUntil,
            lastError: {
              code: error.code,
              message: error.message,
              at: now,
            },
          },
        };
      });
      await chrome.alarms.create(BACKOFF_ALARM_NAME, { when: scheduledUntil });
      await applyBadge(sync, updated);
      return updated.syncState;
    }

    const code = error instanceof ApiError ? error.code : 'UNKNOWN';
    const message = error instanceof Error ? error.message : 'Unexpected polling error.';

    const updated = await updateLocalState((prev) => ({
      ...prev,
      syncState: {
        ...prev.syncState,
        status: 'error',
        consecutiveErrors: prev.syncState.consecutiveErrors + 1,
        lastError: {
          code,
          message,
          at: now,
        },
      },
    }));
    await applyBadge(sync, updated);
    return updated.syncState;
  } finally {
    await releasePollLock();
  }
}
