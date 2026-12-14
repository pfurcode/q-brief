import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../core/api/client.ts';
import {
  DEFAULT_LOCAL_STORAGE,
  DEFAULT_SYNC_STORAGE,
  LOCAL_STORAGE_KEY,
  SYNC_STORAGE_KEY,
  type LocalStorageSchema,
  type QueueConfig,
  type SiteConfig,
  type SyncStorageSchema,
} from '../../core/storage/schema.ts';
import {
  MAX_FETCHED_ISSUES_PER_QUEUE,
  isPollableQueue,
  pollSingleQueue,
  runPollCycle,
} from '../poller.ts';

const SITE: SiteConfig = {
  id: 'site-1',
  baseUrl: 'https://acme.atlassian.net',
  authMode: 'session',
};

function makeJsonResponse(body: unknown, status = 200, headers?: Record<string, string>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json',
      ...(headers ?? {}),
    },
  });
}

function makeRawIssue(key: string) {
  return {
    id: `id-${key}`,
    key,
    fields: {
      summary: `Summary for ${key}`,
      issuetype: { name: 'Incident', iconUrl: 'https://acme.atlassian.net/icons/incident.svg' },
      status: { id: '1', name: 'Open', statusCategory: { key: 'new' } },
      project: { key: key.split('-')[0] ?? 'SD' },
      updated: '2026-01-02T10:00:00.000Z',
      created: '2026-01-01T10:00:00.000Z',
    },
  };
}

function makeQueue(overrides: Partial<QueueConfig>): QueueConfig {
  return {
    id: 'q-1',
    siteId: 'site-1',
    kind: 'jql',
    name: 'Test Queue',
    enabled: true,
    includeInBadge: true,
    notify: false,
    ...overrides,
  };
}

describe('isPollableQueue', () => {
  it('accepts enabled JQL queues with non-empty JQL', () => {
    expect(isPollableQueue(makeQueue({ kind: 'jql', jql: 'assignee = currentUser()' }))).toBe(true);
    expect(isPollableQueue(makeQueue({ kind: 'jql', jql: '   ' }))).toBe(false);
    expect(isPollableQueue(makeQueue({ kind: 'jql', jql: undefined }))).toBe(false);
    expect(
      isPollableQueue(makeQueue({ kind: 'jql', enabled: false, jql: 'assignee = currentUser()' })),
    ).toBe(false);
  });

  it('accepts enabled JSM queues with both serviceDeskId and jsmQueueId', () => {
    expect(
      isPollableQueue(
        makeQueue({ kind: 'jsm_queue', serviceDeskId: '12', jsmQueueId: '45' }),
      ),
    ).toBe(true);
    expect(
      isPollableQueue(
        makeQueue({ kind: 'jsm_queue', serviceDeskId: '12', jsmQueueId: '' }),
      ),
    ).toBe(false);
    expect(
      isPollableQueue(
        makeQueue({ kind: 'jsm_queue', serviceDeskId: undefined, jsmQueueId: '45' }),
      ),
    ).toBe(false);
    expect(
      isPollableQueue(
        makeQueue({ kind: 'jsm_queue', enabled: false, serviceDeskId: '12', jsmQueueId: '45' }),
      ),
    ).toBe(false);
  });
});

describe('pollSingleQueue', () => {
  it('polls a JSM queue via the Service Desk queue issues API', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValueOnce(
      makeJsonResponse({
        size: 2,
        start: 0,
        limit: 50,
        isLastPage: true,
        total: 2,
        values: [makeRawIssue('SD-101'), makeRawIssue('SD-102')],
      }),
    );

    const queue = makeQueue({
      id: 'jsm-q1',
      kind: 'jsm_queue',
      name: 'Unassigned Incidents',
      serviceDeskId: '7',
      jsmQueueId: '23',
    });

    const snapshot = await pollSingleQueue(SITE, queue, undefined, fetchMock);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(
      'https://acme.atlassian.net/rest/servicedeskapi/servicedesk/7/queue/23/issue?start=0&limit=50',
    );
    expect(init?.method).toBe('GET');

    expect(snapshot.queueId).toBe('jsm-q1');
    expect(snapshot.totalCount).toBe(2);
    expect(snapshot.nextPageToken).toBeUndefined();
    expect(snapshot.issues).toHaveLength(2);
    expect(snapshot.issues[0].key).toBe('SD-101');
    expect(snapshot.issues[0].isJsmRequest).toBe(true);
    expect(snapshot.issues[1].isJsmRequest).toBe(true);
  });

  it('recursively paginates JSM queues until isLastPage and deduplicates by key', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        makeJsonResponse({
          size: 2,
          start: 0,
          limit: 50,
          isLastPage: false,
          total: 3,
          values: [makeRawIssue('SD-101'), makeRawIssue('SD-102')],
        }),
      )
      .mockResolvedValueOnce(
        makeJsonResponse({
          size: 2,
          start: 2,
          limit: 50,
          isLastPage: true,
          total: 3,
          values: [makeRawIssue('SD-102'), makeRawIssue('SD-103')],
        }),
      );

    const queue = makeQueue({
      id: 'jsm-multi',
      kind: 'jsm_queue',
      serviceDeskId: '7',
      jsmQueueId: '23',
    });

    const snapshot = await pollSingleQueue(SITE, queue, undefined, fetchMock);

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[0][0]).toBe(
      'https://acme.atlassian.net/rest/servicedeskapi/servicedesk/7/queue/23/issue?start=0&limit=50',
    );
    expect(fetchMock.mock.calls[1][0]).toBe(
      'https://acme.atlassian.net/rest/servicedeskapi/servicedesk/7/queue/23/issue?start=2&limit=50',
    );
    expect(snapshot.issues.map((i) => i.key)).toEqual(['SD-101', 'SD-102', 'SD-103']);
    expect(snapshot.totalCount).toBe(3);
    expect(snapshot.nextPageToken).toBeUndefined();
  });

  it('stops paginating JSM queues at MAX_FETCHED_ISSUES_PER_QUEUE and preserves offset nextPageToken', async () => {
    const pagesNeeded = Math.ceil(MAX_FETCHED_ISSUES_PER_QUEUE / 50);
    const fetchMock = vi.fn<typeof fetch>();
    for (let p = 0; p < pagesNeeded; p += 1) {
      const start = p * 50;
      const values = Array.from({ length: 50 }, (_, idx) => makeRawIssue(`SD-${start + idx + 1}`));
      fetchMock.mockResolvedValueOnce(
        makeJsonResponse({
          size: 50,
          start,
          limit: 50,
          isLastPage: false,
          total: 1250,
          values,
        }),
      );
    }

    const queue = makeQueue({
      id: 'jsm-capped',
      kind: 'jsm_queue',
      serviceDeskId: '7',
      jsmQueueId: '23',
    });

    const snapshot = await pollSingleQueue(SITE, queue, undefined, fetchMock);

    expect(fetchMock).toHaveBeenCalledTimes(pagesNeeded);
    expect(snapshot.issues).toHaveLength(MAX_FETCHED_ISSUES_PER_QUEUE);
    expect(snapshot.totalCount).toBe(1250);
    expect(snapshot.nextPageToken).toBe(String(MAX_FETCHED_ISSUES_PER_QUEUE));
  });

  it('throws VALIDATION_ERROR when a JSM queue is missing IDs', async () => {
    const queue = makeQueue({
      id: 'jsm-bad',
      kind: 'jsm_queue',
      name: 'Broken JSM Queue',
      serviceDeskId: '7',
    });

    await expect(pollSingleQueue(SITE, queue)).rejects.toMatchObject({
      code: 'VALIDATION_ERROR',
    });
  });

  it('propagates ApiError (e.g. 429 RATE_LIMITED) from JSM queue polling', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValueOnce(
      makeJsonResponse({ message: 'Too many requests' }, 429, { 'Retry-After': '60' }),
    );

    const queue = makeQueue({
      id: 'jsm-rl',
      kind: 'jsm_queue',
      serviceDeskId: '7',
      jsmQueueId: '23',
    });

    const err = await pollSingleQueue(SITE, queue, undefined, fetchMock).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect((err as ApiError).code).toBe('RATE_LIMITED');
    expect((err as ApiError).retryAfterMs).toBe(60_000);
  });

  it('recursively paginates a JQL queue, deduplicates by key, and computes exact totalCount without approximate count', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        makeJsonResponse({
          issues: [makeRawIssue('ENG-1'), makeRawIssue('ENG-2')],
          nextPageToken: 'tok-2',
          isLast: false,
        }),
      )
      .mockResolvedValueOnce(
        makeJsonResponse({
          issues: [makeRawIssue('ENG-2'), makeRawIssue('ENG-3')],
          isLast: true,
        }),
      );

    const queue = makeQueue({
      id: 'jql-q1',
      kind: 'jql',
      jql: 'project = ENG',
    });

    const snapshot = await pollSingleQueue(SITE, queue, undefined, fetchMock);

    expect(fetchMock).toHaveBeenCalledTimes(2);
    const firstBody = JSON.parse(String(fetchMock.mock.calls[0][1]?.body)) as {
      maxResults: number;
      nextPageToken?: string;
    };
    const secondBody = JSON.parse(String(fetchMock.mock.calls[1][1]?.body)) as {
      maxResults: number;
      nextPageToken?: string;
    };
    expect(firstBody.maxResults).toBe(100);
    expect(firstBody.nextPageToken).toBeUndefined();
    expect(secondBody.maxResults).toBe(100);
    expect(secondBody.nextPageToken).toBe('tok-2');

    expect(snapshot.queueId).toBe('jql-q1');
    expect(snapshot.totalCount).toBe(3);
    expect(snapshot.nextPageToken).toBeUndefined();
    expect(snapshot.issues.map((i) => i.key)).toEqual(['ENG-1', 'ENG-2', 'ENG-3']);
  });

  it('stops paginating JQL queues at MAX_FETCHED_ISSUES_PER_QUEUE, preserves nextPageToken, and queries approximate count', async () => {
    const pagesNeeded = Math.ceil(MAX_FETCHED_ISSUES_PER_QUEUE / 100);
    const fetchMock = vi.fn<typeof fetch>();
    for (let p = 0; p < pagesNeeded; p += 1) {
      const start = p * 100;
      const issues = Array.from({ length: 100 }, (_, idx) => makeRawIssue(`ENG-${start + idx + 1}`));
      fetchMock.mockResolvedValueOnce(
        makeJsonResponse({
          issues,
          nextPageToken: `tok-${p + 2}`,
          isLast: false,
        }),
      );
    }
    fetchMock.mockResolvedValueOnce(makeJsonResponse({ count: 1420 }));

    const queue = makeQueue({
      id: 'jql-capped',
      kind: 'jql',
      jql: 'project = ENG',
    });

    const snapshot = await pollSingleQueue(SITE, queue, undefined, fetchMock);

    expect(fetchMock).toHaveBeenCalledTimes(pagesNeeded + 1);
    expect(snapshot.issues).toHaveLength(MAX_FETCHED_ISSUES_PER_QUEUE);
    expect(snapshot.nextPageToken).toBe(`tok-${pagesNeeded + 1}`);
    expect(snapshot.totalCount).toBe(1420);
  });

  it('omits nextPageToken and skips approximate count when JQL response marks isLast: true', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValueOnce(
      makeJsonResponse({
        issues: [makeRawIssue('ENG-1')],
        nextPageToken: 'stale-token',
        isLast: true,
      }),
    );

    const queue = makeQueue({
      id: 'jql-last',
      kind: 'jql',
      jql: 'project = ENG',
    });

    const snapshot = await pollSingleQueue(SITE, queue, undefined, fetchMock);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(snapshot.nextPageToken).toBeUndefined();
    expect(snapshot.totalCount).toBe(1);
  });
});

describe('runPollCycle with disabled Spaces', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function setupChromeEnv(initialSync: SyncStorageSchema, initialLocal: LocalStorageSchema) {
    const syncStore: Record<string, unknown> = { [SYNC_STORAGE_KEY]: initialSync };
    const localStore: Record<string, unknown> = { [LOCAL_STORAGE_KEY]: initialLocal };
    const notificationsCreate = vi.fn().mockResolvedValue('notif-id');

    const readKeys = (store: Record<string, unknown>, keys: string | string[]) => {
      const list = Array.isArray(keys) ? keys : [keys];
      const out: Record<string, unknown> = {};
      for (const k of list) {
        if (k in store) {
          out[k] = store[k];
        }
      }
      return out;
    };

    const sessionStore: Record<string, unknown> = {};

    vi.stubGlobal('chrome', {
      storage: {
        sync: {
          get: vi.fn(async (keys: string | string[]) => readKeys(syncStore, keys)),
          set: vi.fn(async (items: Record<string, unknown>) => {
            Object.assign(syncStore, items);
          }),
          remove: vi.fn(async (keys: string | string[]) => {
            for (const k of Array.isArray(keys) ? keys : [keys]) {
              delete syncStore[k];
            }
          }),
        },
        local: {
          get: vi.fn(async (keys: string | string[]) => readKeys(localStore, keys)),
          set: vi.fn(async (items: Record<string, unknown>) => {
            Object.assign(localStore, items);
          }),
        },
        session: {
          get: vi.fn(async (keys: string | string[]) => readKeys(sessionStore, keys)),
          set: vi.fn(async (items: Record<string, unknown>) => {
            Object.assign(sessionStore, items);
          }),
          remove: vi.fn(async (keys: string | string[]) => {
            for (const k of Array.isArray(keys) ? keys : [keys]) {
              delete sessionStore[k];
            }
          }),
        },
      },
      alarms: {
        clear: vi.fn().mockResolvedValue(true),
        create: vi.fn().mockResolvedValue(undefined),
      },
      action: {
        setBadgeText: vi.fn().mockResolvedValue(undefined),
        setBadgeBackgroundColor: vi.fn().mockResolvedValue(undefined),
        setBadgeTextColor: vi.fn().mockResolvedValue(undefined),
        setTitle: vi.fn().mockResolvedValue(undefined),
      },
      notifications: {
        create: notificationsCreate,
      },
    });

    return {
      syncStore,
      localStore,
      notificationsCreate,
      getLocal: () => ({
        ...(localStore[LOCAL_STORAGE_KEY] as LocalStorageSchema),
        snapshots:
          (localStore['qbrief_local_snapshots_v2'] as LocalStorageSchema['snapshots'] | undefined) ??
          (localStore[LOCAL_STORAGE_KEY] as LocalStorageSchema).snapshots,
      }),
      setSync: (next: SyncStorageSchema) => {
        syncStore[SYNC_STORAGE_KEY] = next;
      },
    };
  }

  it('excludes disabled Space issues from unreadKeys and notifications, and does not flood when re-enabled', async () => {
    const queue = makeQueue({
      id: 'q-1',
      kind: 'jql',
      notify: true,
      jql: 'assignee = currentUser()',
    });

    const initialSync: SyncStorageSchema = {
      ...DEFAULT_SYNC_STORAGE,
      site: SITE,
      queues: [queue],
      spaces: [
        { id: '1', key: 'ENG', name: 'Engineering', enabled: true },
        { id: '2', key: 'OPS', name: 'Operations', enabled: false },
      ],
      notifications: {
        enabled: true,
        onNewIssue: true,
        onStatusChanged: true,
        onReassignedToMe: true,
        batchThreshold: 5,
      },
    };

    const initialLocal: LocalStorageSchema = {
      ...DEFAULT_LOCAL_STORAGE,
      snapshots: {
        'q-1': {
          queueId: 'q-1',
          fetchedAt: 1000,
          totalCount: 1,
          issues: [
            {
              id: 'id-ENG-1',
              key: 'ENG-1',
              summary: 'Summary for ENG-1',
              issueType: { name: 'Incident' },
              status: { id: '1', name: 'Open', categoryKey: 'new' },
              projectKey: 'ENG',
              updated: '2026-01-02T10:00:00.000Z',
              created: '2026-01-01T10:00:00.000Z',
            },
          ],
        },
      },
    };

    const env = setupChromeEnv(initialSync, initialLocal);

    const fetchMock = vi
      .fn<typeof fetch>()
      // Poll 1: ENG-2 (enabled) and OPS-1 (disabled) both appear as brand new
      .mockResolvedValueOnce(
        makeJsonResponse({
          issues: [makeRawIssue('ENG-1'), makeRawIssue('ENG-2'), makeRawIssue('OPS-1')],
          isLast: true,
        }),
      )
      // Poll 2 (after re-enabling OPS): same issues remain in queue
      .mockResolvedValueOnce(
        makeJsonResponse({
          issues: [makeRawIssue('ENG-1'), makeRawIssue('ENG-2'), makeRawIssue('OPS-1')],
          isLast: true,
        }),
      );
    vi.stubGlobal('fetch', fetchMock);

    // Poll 1 while OPS is disabled
    await runPollCycle({ manual: false });

    expect(env.getLocal().unreadKeys).toEqual(['ENG-2']);
    expect(env.notificationsCreate).toHaveBeenCalledTimes(1);
    expect(env.notificationsCreate).toHaveBeenCalledWith(
      'qbrief:issue:ENG-2',
      expect.objectContaining({ title: 'New: ENG-2' }),
    );
    // OPS-1 is still cached in snapshot.issues so re-enabling won't treat it as brand new
    expect(env.getLocal().snapshots['q-1'].issues.map((i) => i.key)).toEqual([
      'ENG-1',
      'ENG-2',
      'OPS-1',
    ]);

    // Re-enable OPS and run Poll 2
    env.notificationsCreate.mockClear();
    env.setSync({
      ...initialSync,
      spaces: [
        { id: '1', key: 'ENG', name: 'Engineering', enabled: true },
        { id: '2', key: 'OPS', name: 'Operations', enabled: true },
      ],
    });

    await runPollCycle({ manual: false });

    // No notification flood and OPS-1 is not retroactively marked unread
    expect(env.notificationsCreate).not.toHaveBeenCalled();
    expect(env.getLocal().unreadKeys).toEqual(['ENG-2']);
  });
});
