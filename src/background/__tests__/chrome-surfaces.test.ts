import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  getLocalState,
  getSiteCredentials,
  getSyncConfig,
  LOCAL_CREDS_KEY,
  LOCAL_DRAFTS_KEY,
  setCommentDraft,
  setSiteCredentials,
  setSyncConfig,
  SYNC_CORE_KEY,
  SYNC_FIELDS_KEY,
  SYNC_QUEUES_KEY,
  SYNC_SPACES_KEY,
  updateLocalState,
} from '../../core/storage/repo.ts';
import {
  DEFAULT_LOCAL_STORAGE,
  DEFAULT_SYNC_STORAGE,
  LOCAL_STORAGE_KEY,
  SYNC_STORAGE_KEY,
  type IssueSummary,
  type LocalStorageSchema,
  type SyncStorageSchema,
} from '../../core/storage/schema.ts';
import {
  buildActionMenuItems,
  buildQueueJiraUrl,
  extractJiraKeyFromSelection,
  MENU_ACTION_REFRESH,
  MENU_QUEUE_PREFIX,
} from '../context-menus.ts';
import {
  buildOmniboxSuggestions,
  escapeOmniboxXml,
  resolveOmniboxDestination,
} from '../omnibox.ts';
import { recoverStaleSyncingState } from '../poller.ts';

function makeIssue(key: string, summary: string, overrides?: Partial<IssueSummary>): IssueSummary {
  return {
    id: `id-${key}`,
    key,
    summary,
    issueType: { name: 'Task' },
    status: { id: '1', name: 'In Progress', categoryKey: 'indeterminate' },
    projectKey: key.split('-')[0] ?? 'ENG',
    updated: '2026-12-13T10:00:00.000Z',
    created: '2026-12-01T10:00:00.000Z',
    ...overrides,
  };
}

function makeMockChromeStorage(
  initialSync: Record<string, unknown> = {},
  initialLocal: Record<string, unknown> = {},
  initialSession: Record<string, unknown> = {},
) {
  const syncStore = { ...initialSync };
  const localStore = { ...initialLocal };
  const sessionStore = { ...initialSession };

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
  });

  return { syncStore, localStore, sessionStore };
}

describe('omnibox helpers', () => {
  it('escapes XML special characters for Chrome omnibox descriptions', () => {
    expect(escapeOmniboxXml('Fix A & B <script>"alert"</script>')).toBe(
      'Fix A &amp; B &lt;script&gt;&quot;alert&quot;&lt;/script&gt;',
    );
  });

  it('ranks exact key matches above summary matches and respects disabled Spaces', () => {
    const sync: SyncStorageSchema = {
      ...DEFAULT_SYNC_STORAGE,
      site: { id: 's1', baseUrl: 'https://acme.atlassian.net', authMode: 'session' },
      queues: [
        {
          id: 'q1',
          siteId: 's1',
          kind: 'jql',
          name: 'All',
          enabled: true,
          includeInBadge: true,
          notify: false,
          jql: 'ORDER BY updated DESC',
        },
      ],
      spaces: [
        { id: '1', key: 'ENG', name: 'Engineering', enabled: true },
        { id: '2', key: 'OPS', name: 'Operations', enabled: false },
      ],
    };

    const local: LocalStorageSchema = {
      ...DEFAULT_LOCAL_STORAGE,
      unreadKeys: ['ENG-42'],
      snapshots: {
        q1: {
          queueId: 'q1',
          fetchedAt: 1,
          totalCount: 3,
          issues: [
            makeIssue('ENG-10', 'Investigate ENG-42 regression & fix <cache>'),
            makeIssue('ENG-42', 'Cache invalidation bug'),
            makeIssue('OPS-42', 'Hidden disabled space ticket'),
          ],
        },
      },
    };

    const results = buildOmniboxSuggestions('ENG-42', sync, local);
    expect(results.map((r) => r.content)).toEqual(['ENG-42', 'ENG-10']);
    expect(results[0].description).toContain('<match>ENG-42</match>');
    expect(results[0].description).toContain('unread');
    expect(results[1].description).toContain('&amp; fix &lt;cache&gt;');
  });

  it('resolves exact issue keys to /browse/KEY and free text to JQL search', () => {
    expect(resolveOmniboxDestination('it-99', 'https://acme.atlassian.net/')).toBe(
      'https://acme.atlassian.net/browse/IT-99',
    );
    expect(resolveOmniboxDestination('login outage', 'https://acme.atlassian.net')).toBe(
      'https://acme.atlassian.net/issues/?jql=text%20~%20%22login%20outage%22%20ORDER%20BY%20updated%20DESC',
    );
    expect(resolveOmniboxDestination('', 'https://acme.atlassian.net')).toBe(
      'https://acme.atlassian.net',
    );
    expect(resolveOmniboxDestination('IT-99', undefined)).toBeNull();
  });
});

describe('context menu helpers', () => {
  it('extracts Jira issue keys from surrounding text and returns null otherwise', () => {
    expect(extractJiraKeyFromSelection('Please review eng-1234 today')).toBe('ENG-1234');
    expect(extractJiraKeyFromSelection('SD_OPS-7')).toBe('SD_OPS-7');
    expect(extractJiraKeyFromSelection('no ticket key here')).toBeNull();
    expect(extractJiraKeyFromSelection(undefined)).toBeNull();
  });

  it('builds flat top-level action menu with Refresh plus at most 5 enabled queues and live counts', () => {
    const sync: SyncStorageSchema = {
      ...DEFAULT_SYNC_STORAGE,
      site: { id: 's1', baseUrl: 'https://acme.atlassian.net', authMode: 'session' },
      queues: [
        { id: 'q1', siteId: 's1', kind: 'jql', name: 'Q1', enabled: true, includeInBadge: true, notify: false, jql: 'project = ENG' },
        { id: 'q2', siteId: 's1', kind: 'jql', name: 'Disabled', enabled: false, includeInBadge: true, notify: false, jql: 'project = ENG' },
        { id: 'q3', siteId: 's1', kind: 'jql', name: 'Q3', enabled: true, includeInBadge: true, notify: false, jql: 'project = ENG' },
        { id: 'q4', siteId: 's1', kind: 'jql', name: 'Q4', enabled: true, includeInBadge: true, notify: false, jql: 'project = ENG' },
        { id: 'q5', siteId: 's1', kind: 'jql', name: 'Q5', enabled: true, includeInBadge: true, notify: false, jql: 'project = ENG' },
        { id: 'q6', siteId: 's1', kind: 'jql', name: 'Q6', enabled: true, includeInBadge: true, notify: false, jql: 'project = ENG' },
        { id: 'q7', siteId: 's1', kind: 'jql', name: 'Q7 Overflow', enabled: true, includeInBadge: true, notify: false, jql: 'project = ENG' },
      ],
      spaces: [
        { id: '1', key: 'ENG', name: 'Engineering', enabled: true },
        { id: '2', key: 'OPS', name: 'Operations', enabled: false },
      ],
    };

    const local: LocalStorageSchema = {
      ...DEFAULT_LOCAL_STORAGE,
      snapshots: {
        q1: {
          queueId: 'q1',
          fetchedAt: 1,
          totalCount: 2,
          issues: [makeIssue('ENG-1', 'Visible'), makeIssue('OPS-1', 'Hidden')],
        },
        q3: {
          queueId: 'q3',
          fetchedAt: 1,
          totalCount: 0,
          issues: [],
        },
      },
    };

    const items = buildActionMenuItems(sync, local);
    expect(items).toHaveLength(6); // 1 Refresh + 5 enabled queues (Chrome max = 6)
    expect(items.every((item) => !item.parentId)).toBe(true); // flat, no submenus
    expect(items[0]).toMatchObject({ id: MENU_ACTION_REFRESH, title: 'Refresh queues now' });
    expect(items[1]).toMatchObject({ id: `${MENU_QUEUE_PREFIX}q1`, title: 'Q1 (1)' });
    expect(items[2]).toMatchObject({ id: `${MENU_QUEUE_PREFIX}q3`, title: 'Q3 (0)' });
    expect(items[3]).toMatchObject({ id: `${MENU_QUEUE_PREFIX}q4`, title: 'Q4' });
    expect(items.some((item) => item.id === `${MENU_QUEUE_PREFIX}q2`)).toBe(false);
    expect(items.some((item) => item.id === `${MENU_QUEUE_PREFIX}q7`)).toBe(false);
  });

  it('builds direct Jira URLs for JQL and JSM queues', () => {
    expect(
      buildQueueJiraUrl('https://acme.atlassian.net/', {
        id: 'q1',
        siteId: 's1',
        kind: 'jql',
        name: 'My Open',
        enabled: true,
        includeInBadge: true,
        notify: false,
        jql: 'assignee = currentUser()',
      }),
    ).toBe('https://acme.atlassian.net/issues/?jql=assignee%20%3D%20currentUser()');

    expect(
      buildQueueJiraUrl(
        'https://acme.atlassian.net',
        {
          id: 'q2',
          siteId: 's1',
          kind: 'jsm_queue',
          name: 'Incidents',
          enabled: true,
          includeInBadge: true,
          notify: false,
          serviceDeskId: '7',
          jsmQueueId: '23',
        },
        {
          queueId: 'q2',
          fetchedAt: 1,
          totalCount: 1,
          issues: [makeIssue('SD-101', 'Outage', { projectKey: 'SD' })],
        },
      ),
    ).toBe('https://acme.atlassian.net/jira/servicedesk/projects/SD/queues/custom/23');
  });
});

describe('sharded storage repo & poller recovery', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('migrates legacy sync storage to 4 sharded keys and cleans up legacy key', async () => {
    const legacySync: SyncStorageSchema = {
      ...DEFAULT_SYNC_STORAGE,
      site: { id: 's1', baseUrl: 'https://acme.atlassian.net', authMode: 'session' },
      queues: [
        {
          id: 'q1',
          siteId: 's1',
          kind: 'jql',
          name: 'My Queue',
          enabled: true,
          includeInBadge: true,
          notify: false,
          jql: 'assignee = currentUser()',
        },
      ],
    };

    const { syncStore } = makeMockChromeStorage({ [SYNC_STORAGE_KEY]: legacySync });

    const loaded = await getSyncConfig();
    expect(loaded.site?.baseUrl).toBe('https://acme.atlassian.net');
    expect(loaded.queues).toHaveLength(1);

    await setSyncConfig(loaded);

    expect(syncStore[SYNC_CORE_KEY]).toBeDefined();
    expect(syncStore[SYNC_QUEUES_KEY]).toHaveLength(1);
    expect(syncStore[SYNC_SPACES_KEY]).toEqual([]);
    expect(syncStore[SYNC_FIELDS_KEY]).toEqual([]);
    expect(SYNC_STORAGE_KEY in syncStore).toBe(false);

    const reloaded = await getSyncConfig();
    expect(reloaded.queues[0].name).toBe('My Queue');
  });

  it('keeps comment drafts and credentials isolated from snapshot poll writes', async () => {
    const { localStore } = makeMockChromeStorage({}, { [LOCAL_STORAGE_KEY]: DEFAULT_LOCAL_STORAGE });

    await setCommentDraft('ENG-1', 'Draft reply in progress');
    await setSiteCredentials('s1', { email: 'me@acme.com', token: 'secret-token' });

    // Background poll updates snapshots on LOCAL_STORAGE_KEY without touching split keys
    await updateLocalState((prev) => ({
      ...prev,
      unreadKeys: ['ENG-1'],
    }));

    expect(localStore[LOCAL_DRAFTS_KEY]).toEqual({ 'ENG-1': 'Draft reply in progress' });
    expect(localStore[LOCAL_CREDS_KEY]).toEqual({
      s1: { email: 'me@acme.com', token: 'secret-token' },
    });

    const fullState = await getLocalState();
    expect(fullState.commentDrafts['ENG-1']).toBe('Draft reply in progress');
    expect(fullState.unreadKeys).toEqual(['ENG-1']);
    expect(await getSiteCredentials('s1')).toEqual({
      email: 'me@acme.com',
      token: 'secret-token',
    });
  });

  it('recovers stuck syncing state when no active session poll lock exists', async () => {
    makeMockChromeStorage(
      {},
      {
        [LOCAL_STORAGE_KEY]: {
          ...DEFAULT_LOCAL_STORAGE,
          syncState: {
            status: 'syncing',
            lastSyncAt: 1000,
            backoffUntil: null,
            consecutiveErrors: 0,
          },
        },
      },
      {},
    );

    await recoverStaleSyncingState();
    const state = await getLocalState();
    expect(state.syncState.status).toBe('idle');
  });
});
