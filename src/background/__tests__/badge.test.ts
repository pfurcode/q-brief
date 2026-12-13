import { describe, expect, it } from 'vitest';
import {
  DEFAULT_LOCAL_STORAGE,
  DEFAULT_SYNC_STORAGE,
  type IssueSummary,
  type LocalStorageSchema,
  type QueueConfig,
  type SyncStorageSchema,
} from '../../core/storage/schema.ts';
import { computeBadgeState } from '../badge.ts';
import { computeBackoffMs } from '../poller.ts';

function makeIssue(key: string): IssueSummary {
  return {
    id: key,
    key,
    summary: `Summary for ${key}`,
    issueType: { name: 'Task' },
    status: { id: '1', name: 'Open', categoryKey: 'new' },
    projectKey: key.split('-')[0] ?? 'PROJ',
    updated: '2026-01-01T00:00:00.000Z',
    created: '2026-01-01T00:00:00.000Z',
  };
}

function makeQueue(overrides: Partial<QueueConfig> & { id: string }): QueueConfig {
  return {
    siteId: 'site-1',
    kind: 'jql',
    name: `Queue ${overrides.id}`,
    enabled: true,
    includeInBadge: true,
    notify: false,
    jql: 'assignee = currentUser()',
    ...overrides,
  };
}

function makeSync(overrides?: Partial<SyncStorageSchema>): SyncStorageSchema {
  return {
    ...DEFAULT_SYNC_STORAGE,
    site: {
      id: 'site-1',
      baseUrl: 'https://acme.atlassian.net',
      authMode: 'session',
    },
    queues: [makeQueue({ id: 'q1' })],
    ...overrides,
  };
}

function makeLocal(overrides?: Partial<LocalStorageSchema>): LocalStorageSchema {
  return {
    ...DEFAULT_LOCAL_STORAGE,
    ...overrides,
    syncState: {
      ...DEFAULT_LOCAL_STORAGE.syncState,
      ...(overrides?.syncState ?? {}),
    },
  };
}

describe('computeBadgeState', () => {
  it('returns unconfigured state when no site is configured', () => {
    const state = computeBadgeState(
      makeSync({ site: null }),
      makeLocal(),
    );
    expect(state).toEqual({
      text: '',
      color: '#0C66E4',
      textColor: '#FFFFFF',
      title: 'Q Brief: Not configured',
    });
  });

  it('returns red exclamation badge when auth is required', () => {
    const state = computeBadgeState(
      makeSync(),
      makeLocal({
        syncState: {
          status: 'auth_required',
          lastSyncAt: null,
          backoffUntil: null,
          consecutiveErrors: 0,
        },
      }),
    );
    expect(state).toEqual({
      text: '!',
      color: '#CA3521',
      textColor: '#FFFFFF',
      title: 'Q Brief: Sign in to Jira required',
    });
  });

  it('returns yellow warning badge on error and rate_limited statuses', () => {
    const errState = computeBadgeState(
      makeSync(),
      makeLocal({
        syncState: {
          status: 'error',
          lastSyncAt: null,
          backoffUntil: null,
          consecutiveErrors: 2,
          lastError: { code: 'NETWORK_ERROR', message: 'Offline', at: 1000 },
        },
      }),
    );
    expect(errState.text).toBe('!');
    expect(errState.color).toBe('#E2B203');
    expect(errState.textColor).toBe('#172B4D');
    expect(errState.title).toContain('Offline');

    const rateState = computeBadgeState(
      makeSync(),
      makeLocal({
        syncState: {
          status: 'rate_limited',
          lastSyncAt: null,
          backoffUntil: 5000,
          consecutiveErrors: 1,
        },
      }),
    );
    expect(rateState.text).toBe('!');
    expect(rateState.color).toBe('#E2B203');
    expect(rateState.textColor).toBe('#172B4D');
    expect(rateState.title).toContain('Rate limited');
  });

  it('hides or dims badge when paused_off_hours', () => {
    const local = makeLocal({
      snapshots: {
        q1: {
          queueId: 'q1',
          fetchedAt: 1000,
          totalCount: 7,
          issues: [makeIssue('PROJ-1')],
        },
      },
      syncState: {
        status: 'paused_off_hours',
        lastSyncAt: 1000,
        backoffUntil: null,
        consecutiveErrors: 0,
      },
    });

    const hidden = computeBadgeState(
      makeSync({
        workHours: { ...DEFAULT_SYNC_STORAGE.workHours, enabled: true, offHoursBadge: 'hide' },
      }),
      local,
    );
    expect(hidden.text).toBe('');
    expect(hidden.color).toBe('#626F86');

    const dimmed = computeBadgeState(
      makeSync({
        workHours: { ...DEFAULT_SYNC_STORAGE.workHours, enabled: true, offHoursBadge: 'dim' },
      }),
      local,
    );
    expect(dimmed.text).toBe('7');
    expect(dimmed.color).toBe('#626F86');
  });

  it('sums totalCount across enabled queues with includeInBadge in total mode', () => {
    const sync = makeSync({
      queues: [
        makeQueue({ id: 'q1', enabled: true, includeInBadge: true }),
        makeQueue({ id: 'q2', enabled: true, includeInBadge: true }),
        makeQueue({ id: 'q3', enabled: false, includeInBadge: true }),
        makeQueue({ id: 'q4', enabled: true, includeInBadge: false }),
      ],
      ui: { ...DEFAULT_SYNC_STORAGE.ui, badgeMode: 'total' },
    });

    const local = makeLocal({
      snapshots: {
        q1: { queueId: 'q1', fetchedAt: 1, totalCount: 4, issues: [] },
        q2: { queueId: 'q2', fetchedAt: 1, totalCount: 5, issues: [] },
        q3: { queueId: 'q3', fetchedAt: 1, totalCount: 10, issues: [] },
        q4: { queueId: 'q4', fetchedAt: 1, totalCount: 20, issues: [] },
      },
    });

    const state = computeBadgeState(sync, local);
    expect(state.text).toBe('9');
    expect(state.color).toBe('#0C66E4');
  });

  it('counts unique matching unreadKeys across eligible queues in unread mode', () => {
    const sync = makeSync({
      queues: [
        makeQueue({ id: 'q1', enabled: true, includeInBadge: true }),
        makeQueue({ id: 'q2', enabled: true, includeInBadge: true }),
        makeQueue({ id: 'q3', enabled: true, includeInBadge: false }),
      ],
      ui: { ...DEFAULT_SYNC_STORAGE.ui, badgeMode: 'unread' },
    });

    const local = makeLocal({
      unreadKeys: ['PROJ-1', 'PROJ-2', 'PROJ-3', 'PROJ-99'],
      snapshots: {
        q1: {
          queueId: 'q1',
          fetchedAt: 1,
          totalCount: 2,
          issues: [makeIssue('PROJ-1'), makeIssue('PROJ-2')],
        },
        q2: {
          queueId: 'q2',
          fetchedAt: 1,
          totalCount: 2,
          issues: [makeIssue('PROJ-2'), makeIssue('PROJ-4')],
        },
        q3: {
          queueId: 'q3',
          fetchedAt: 1,
          totalCount: 1,
          issues: [makeIssue('PROJ-3')],
        },
      },
    });

    const state = computeBadgeState(sync, local);
    // PROJ-1 and PROJ-2 match eligible queues (PROJ-2 deduplicated); PROJ-3 is excluded; PROJ-99 not in snapshots
    expect(state.text).toBe('2');
    expect(state.color).toBe('#0C66E4');
  });

  it('returns empty string for 0 count and caps display at 99+', () => {
    const sync = makeSync();

    const zeroState = computeBadgeState(
      sync,
      makeLocal({
        snapshots: { q1: { queueId: 'q1', fetchedAt: 1, totalCount: 0, issues: [] } },
      }),
    );
    expect(zeroState.text).toBe('');

    const ninetyNine = computeBadgeState(
      sync,
      makeLocal({
        snapshots: { q1: { queueId: 'q1', fetchedAt: 1, totalCount: 99, issues: [] } },
      }),
    );
    expect(ninetyNine.text).toBe('99');

    const capped = computeBadgeState(
      sync,
      makeLocal({
        snapshots: { q1: { queueId: 'q1', fetchedAt: 1, totalCount: 142, issues: [] } },
      }),
    );
    expect(capped.text).toBe('99+');
  });

  it('excludes issues from disabled Spaces in both total and unread badge modes', () => {
    const spaces = [
      { id: '1', key: 'ENG', name: 'Engineering', enabled: true },
      { id: '2', key: 'OPS', name: 'Operations', enabled: false },
    ];

    const local = makeLocal({
      unreadKeys: ['ENG-1', 'OPS-1', 'OPS-2', 'NEW-1'],
      snapshots: {
        q1: {
          queueId: 'q1',
          fetchedAt: 1,
          totalCount: 4,
          issues: [
            makeIssue('ENG-1'),
            makeIssue('OPS-1'),
            { ...makeIssue('OPS-2'), projectKey: 'ops' },
            makeIssue('NEW-1'),
          ],
        },
      },
    });

    const totalState = computeBadgeState(
      makeSync({
        spaces,
        ui: { ...DEFAULT_SYNC_STORAGE.ui, badgeMode: 'total' },
      }),
      local,
    );
    // ENG-1 (enabled) + NEW-1 (unknown -> enabled); OPS-1 and ops/OPS-2 excluded
    expect(totalState.text).toBe('2');

    const unreadState = computeBadgeState(
      makeSync({
        spaces,
        ui: { ...DEFAULT_SYNC_STORAGE.ui, badgeMode: 'unread' },
      }),
      local,
    );
    expect(unreadState.text).toBe('2');

    // When all spaces are enabled, total mode continues using snapshot.totalCount
    const allEnabledState = computeBadgeState(
      makeSync({
        spaces: [
          { id: '1', key: 'ENG', name: 'Engineering', enabled: true },
          { id: '2', key: 'OPS', name: 'Operations', enabled: true },
        ],
        ui: { ...DEFAULT_SYNC_STORAGE.ui, badgeMode: 'total' },
      }),
      makeLocal({
        snapshots: { q1: { queueId: 'q1', fetchedAt: 1, totalCount: 42, issues: [makeIssue('ENG-1')] } },
      }),
    );
    expect(allEnabledState.text).toBe('42');
  });

  it('returns empty badge text (0 count) when all discovered Spaces are disabled in both total and unread modes', () => {
    const allDisabledSpaces = [
      { id: '1', key: 'ENG', name: 'Engineering', enabled: false },
      { id: '2', key: 'OPS', name: 'Operations', enabled: false },
    ];

    const local = makeLocal({
      unreadKeys: ['ENG-1', 'OPS-1'],
      snapshots: {
        q1: {
          queueId: 'q1',
          fetchedAt: 1,
          totalCount: 2,
          issues: [makeIssue('ENG-1'), makeIssue('OPS-1')],
        },
      },
    });

    const totalState = computeBadgeState(
      makeSync({
        spaces: allDisabledSpaces,
        ui: { ...DEFAULT_SYNC_STORAGE.ui, badgeMode: 'total' },
      }),
      local,
    );
    expect(totalState.text).toBe('');
    expect(totalState.title).toBe('Q Brief: Up to date');

    const unreadState = computeBadgeState(
      makeSync({
        spaces: allDisabledSpaces,
        ui: { ...DEFAULT_SYNC_STORAGE.ui, badgeMode: 'unread' },
      }),
      local,
    );
    expect(unreadState.text).toBe('');
    expect(unreadState.title).toBe('Q Brief: Up to date');
  });
});

describe('computeBackoffMs', () => {
  it('computes exponential backoff starting at 30s and capping at 15 min', () => {
    expect(computeBackoffMs(1)).toBe(30_000);
    expect(computeBackoffMs(2)).toBe(60_000);
    expect(computeBackoffMs(3)).toBe(120_000);
    expect(computeBackoffMs(4)).toBe(240_000);
    expect(computeBackoffMs(5)).toBe(480_000);
    expect(computeBackoffMs(6)).toBe(15 * 60_000);
    expect(computeBackoffMs(20)).toBe(15 * 60_000);
  });

  it('respects retryAfterMs clamped to [5s, 15m]', () => {
    expect(computeBackoffMs(1, 1_000)).toBe(5_000);
    expect(computeBackoffMs(1, 45_000)).toBe(45_000);
    expect(computeBackoffMs(1, 60 * 60_000)).toBe(15 * 60_000);
  });
});
