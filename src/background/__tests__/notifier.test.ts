import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  IssueSummary,
  NotificationConfig,
  QueueConfig,
  QueueSnapshot,
} from '../../core/storage/schema.ts';
import {
  computePollNotifications,
  dispatchPollNotifications,
  type NotificationEvent,
} from '../notifier.ts';

function makeIssue(key: string, overrides: Partial<IssueSummary> = {}): IssueSummary {
  return {
    id: `id-${key}`,
    key,
    summary: `Summary for ${key}`,
    issueType: { name: 'Task' },
    status: { id: '1', name: 'Open', categoryKey: 'new' },
    assignee: null,
    projectKey: key.split('-')[0] ?? 'PROJ',
    updated: '2026-01-02T10:00:00.000Z',
    created: '2026-01-01T10:00:00.000Z',
    ...overrides,
  };
}

function makeQueue(overrides: Partial<QueueConfig> = {}): QueueConfig {
  return {
    id: 'q-1',
    siteId: 'site-1',
    kind: 'jql',
    name: 'My Queue',
    enabled: true,
    includeInBadge: true,
    notify: true,
    jql: 'assignee = currentUser()',
    ...overrides,
  };
}

function makeSnapshot(queueId: string, issues: IssueSummary[]): QueueSnapshot {
  return {
    queueId,
    fetchedAt: Date.now(),
    totalCount: issues.length,
    issues,
  };
}

function makeConfig(overrides: Partial<NotificationConfig> = {}): NotificationConfig {
  return {
    enabled: true,
    onNewIssue: true,
    onStatusChanged: true,
    onReassignedToMe: true,
    batchThreshold: 3,
    ...overrides,
  };
}

describe('computePollNotifications', () => {
  it('produces 0 events on initial sync when a queue has no previous snapshot', () => {
    const queue = makeQueue({ id: 'q-1' });
    const events = computePollNotifications({
      queues: [queue],
      previousSnapshots: {},
      nextSnapshots: {
        'q-1': makeSnapshot('q-1', [makeIssue('PROJ-1'), makeIssue('PROJ-2')]),
      },
      config: makeConfig(),
      currentUserAccountId: 'acc-me',
    });

    expect(events).toEqual([]);
  });

  it('detects new issues, status changes, and reassignments to current user', () => {
    const queue = makeQueue({ id: 'q-1' });
    const prevIssues = [
      makeIssue('PROJ-1', {
        status: { id: '1', name: 'Open', categoryKey: 'new' },
        assignee: { accountId: 'acc-other', displayName: 'Alex' },
      }),
      makeIssue('PROJ-2', {
        status: { id: '1', name: 'Open', categoryKey: 'new' },
        assignee: null,
      }),
      makeIssue('PROJ-3', {
        status: { id: '2', name: 'In Progress', categoryKey: 'indeterminate' },
        assignee: { accountId: 'acc-me', displayName: 'Me' },
      }),
    ];
    const nextIssues = [
      // Status changed
      makeIssue('PROJ-1', {
        status: { id: '2', name: 'In Progress', categoryKey: 'indeterminate' },
        assignee: { accountId: 'acc-other', displayName: 'Alex' },
      }),
      // Reassigned to me (from unassigned)
      makeIssue('PROJ-2', {
        status: { id: '1', name: 'Open', categoryKey: 'new' },
        assignee: { accountId: 'acc-me', displayName: 'Me' },
      }),
      // Unchanged (already assigned to me, same status)
      makeIssue('PROJ-3', {
        status: { id: '2', name: 'In Progress', categoryKey: 'indeterminate' },
        assignee: { accountId: 'acc-me', displayName: 'Me' },
      }),
      // Brand new issue
      makeIssue('PROJ-4'),
    ];

    const events = computePollNotifications({
      queues: [queue],
      previousSnapshots: { 'q-1': makeSnapshot('q-1', prevIssues) },
      nextSnapshots: { 'q-1': makeSnapshot('q-1', nextIssues) },
      config: makeConfig(),
      currentUserAccountId: 'acc-me',
    });

    expect(events).toHaveLength(3);
    expect(events.map((e) => [e.issue.key, e.type])).toEqual([
      ['PROJ-1', 'status_changed'],
      ['PROJ-2', 'reassigned_to_me'],
      ['PROJ-4', 'new'],
    ]);
    expect(events[0].previousStatusName).toBe('Open');
  });

  it('does not emit reassigned_to_me when currentUserAccountId is unknown', () => {
    const queue = makeQueue({ id: 'q-1' });
    const events = computePollNotifications({
      queues: [queue],
      previousSnapshots: {
        'q-1': makeSnapshot('q-1', [makeIssue('PROJ-1', { assignee: null })]),
      },
      nextSnapshots: {
        'q-1': makeSnapshot('q-1', [
          makeIssue('PROJ-1', { assignee: { accountId: 'acc-me', displayName: 'Me' } }),
        ]),
      },
      config: makeConfig(),
      currentUserAccountId: undefined,
    });

    expect(events).toEqual([]);
  });

  it('deduplicates events across queues by issue key with priority reassigned_to_me > new > status_changed', () => {
    const qStatus = makeQueue({ id: 'q-status', name: 'All Team' });
    const qNew = makeQueue({ id: 'q-new', name: 'Assigned to Me' });
    const qReassigned = makeQueue({ id: 'q-reassigned', name: 'Triage' });

    const issueBefore = makeIssue('PROJ-10', {
      status: { id: '1', name: 'Open', categoryKey: 'new' },
      assignee: { accountId: 'acc-other', displayName: 'Alex' },
    });
    const issueAfter = makeIssue('PROJ-10', {
      status: { id: '2', name: 'In Progress', categoryKey: 'indeterminate' },
      assignee: { accountId: 'acc-me', displayName: 'Me' },
    });

    const issue2Before = makeIssue('PROJ-20', {
      status: { id: '1', name: 'Open', categoryKey: 'new' },
    });
    const issue2After = makeIssue('PROJ-20', {
      status: { id: '2', name: 'In Review', categoryKey: 'indeterminate' },
    });

    const events = computePollNotifications({
      queues: [qStatus, qNew, qReassigned],
      previousSnapshots: {
        // qStatus: PROJ-10 status changed (and reassigned), PROJ-20 status changed
        'q-status': makeSnapshot('q-status', [issue2Before]),
        // qNew: PROJ-10 and PROJ-20 are new to this queue
        'q-new': makeSnapshot('q-new', []),
        // qReassigned: PROJ-10 existed and was reassigned to me
        'q-reassigned': makeSnapshot('q-reassigned', [issueBefore]),
      },
      nextSnapshots: {
        'q-status': makeSnapshot('q-status', [issue2After]),
        'q-new': makeSnapshot('q-new', [issueAfter, issue2After]),
        'q-reassigned': makeSnapshot('q-reassigned', [issueAfter]),
      },
      config: makeConfig(),
      currentUserAccountId: 'acc-me',
    });

    expect(events).toHaveLength(2);
    const byKey = new Map(events.map((e) => [e.issue.key, e.type]));
    // PROJ-10 was 'new' in q-new and 'reassigned_to_me' in q-reassigned -> reassigned_to_me wins
    expect(byKey.get('PROJ-10')).toBe('reassigned_to_me');
    // PROJ-20 was 'status_changed' in q-status and 'new' in q-new -> new wins
    expect(byKey.get('PROJ-20')).toBe('new');
  });

  it('respects queue.notify: false, queue.enabled: false, and individual NotificationConfig flags', () => {
    const qMuted = makeQueue({ id: 'q-muted', notify: false });
    const qDisabled = makeQueue({ id: 'q-disabled', enabled: false, notify: true });
    const qActive = makeQueue({ id: 'q-active', enabled: true, notify: true });

    const prev = {
      'q-muted': makeSnapshot('q-muted', []),
      'q-disabled': makeSnapshot('q-disabled', []),
      'q-active': makeSnapshot('q-active', [
        makeIssue('ACT-1', { status: { id: '1', name: 'Open', categoryKey: 'new' } }),
        makeIssue('ACT-2', { assignee: null }),
      ]),
    };
    const next = {
      'q-muted': makeSnapshot('q-muted', [makeIssue('MUTE-1')]),
      'q-disabled': makeSnapshot('q-disabled', [makeIssue('DIS-1')]),
      'q-active': makeSnapshot('q-active', [
        makeIssue('ACT-1', { status: { id: '2', name: 'Done', categoryKey: 'done' } }),
        makeIssue('ACT-2', { assignee: { accountId: 'acc-me', displayName: 'Me' } }),
        makeIssue('ACT-3'),
      ]),
    };

    // Master switch off
    expect(
      computePollNotifications({
        queues: [qMuted, qDisabled, qActive],
        previousSnapshots: prev,
        nextSnapshots: next,
        config: makeConfig({ enabled: false }),
        currentUserAccountId: 'acc-me',
      }),
    ).toEqual([]);

    // Only onNewIssue enabled
    const newOnly = computePollNotifications({
      queues: [qMuted, qDisabled, qActive],
      previousSnapshots: prev,
      nextSnapshots: next,
      config: makeConfig({ onNewIssue: true, onStatusChanged: false, onReassignedToMe: false }),
      currentUserAccountId: 'acc-me',
    });
    expect(newOnly.map((e) => [e.issue.key, e.type])).toEqual([['ACT-3', 'new']]);

    // Only onStatusChanged enabled
    const statusOnly = computePollNotifications({
      queues: [qMuted, qDisabled, qActive],
      previousSnapshots: prev,
      nextSnapshots: next,
      config: makeConfig({ onNewIssue: false, onStatusChanged: true, onReassignedToMe: false }),
      currentUserAccountId: 'acc-me',
    });
    expect(statusOnly.map((e) => [e.issue.key, e.type])).toEqual([['ACT-1', 'status_changed']]);

    // Only onReassignedToMe enabled
    const reassignedOnly = computePollNotifications({
      queues: [qMuted, qDisabled, qActive],
      previousSnapshots: prev,
      nextSnapshots: next,
      config: makeConfig({ onNewIssue: false, onStatusChanged: false, onReassignedToMe: true }),
      currentUserAccountId: 'acc-me',
    });
    expect(reassignedOnly.map((e) => [e.issue.key, e.type])).toEqual([
      ['ACT-2', 'reassigned_to_me'],
    ]);
  });

  it('excludes issues from disabled Spaces from desktop notifications', () => {
    const queue = makeQueue({ id: 'q-1', enabled: true, notify: true });
    const prev = {
      'q-1': makeSnapshot('q-1', [
        makeIssue('OPS-1', { status: { id: '1', name: 'Open', categoryKey: 'new' } }),
        makeIssue('ENG-1', { assignee: null }),
      ]),
    };
    const next = {
      'q-1': makeSnapshot('q-1', [
        makeIssue('OPS-1', { status: { id: '2', name: 'Done', categoryKey: 'done' } }),
        makeIssue('OPS-2', { projectKey: 'ops' }),
        makeIssue('ENG-1', { assignee: { accountId: 'acc-me', displayName: 'Me' } }),
        makeIssue('NEW-1'),
      ]),
    };

    const events = computePollNotifications({
      queues: [queue],
      previousSnapshots: prev,
      nextSnapshots: next,
      config: makeConfig(),
      currentUserAccountId: 'acc-me',
      spaces: [
        { id: '1', key: 'ENG', name: 'Engineering', enabled: true },
        { id: '2', key: 'OPS', name: 'Operations', enabled: false },
      ],
    });

    expect(events.map((e) => [e.issue.key, e.type])).toEqual([
      ['ENG-1', 'reassigned_to_me'],
      ['NEW-1', 'new'],
    ]);
  });
});

describe('dispatchPollNotifications', () => {
  const createMock = vi.fn();

  beforeEach(() => {
    createMock.mockReset();
    createMock.mockResolvedValue('notif-id');
    vi.stubGlobal('chrome', {
      notifications: {
        create: createMock,
      },
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('does nothing when disabled, events empty, or chrome.notifications is unavailable', async () => {
    const sampleEvent: NotificationEvent = {
      type: 'new',
      issue: makeIssue('PROJ-1'),
      queueId: 'q-1',
      queueName: 'Queue',
    };

    await dispatchPollNotifications([sampleEvent], makeConfig({ enabled: false }));
    await dispatchPollNotifications([], makeConfig({ enabled: true }));
    expect(createMock).not.toHaveBeenCalled();

    vi.stubGlobal('chrome', {});
    await dispatchPollNotifications([sampleEvent], makeConfig({ enabled: true }));
    expect(createMock).not.toHaveBeenCalled();
  });

  it('creates individual notifications when events.length <= batchThreshold', async () => {
    const events: NotificationEvent[] = [
      {
        type: 'new',
        issue: makeIssue('PROJ-1', { summary: 'Login page returns 500' }),
        queueId: 'q-1',
        queueName: 'Incidents',
      },
      {
        type: 'reassigned_to_me',
        issue: makeIssue('PROJ-2', { summary: 'Database migration review' }),
        queueId: 'q-1',
        queueName: 'Incidents',
      },
      {
        type: 'status_changed',
        issue: makeIssue('PROJ-3', {
          summary: 'Update API docs',
          status: { id: '2', name: 'In Progress', categoryKey: 'indeterminate' },
        }),
        queueId: 'q-1',
        queueName: 'Incidents',
        previousStatusName: 'Open',
      },
    ];

    await dispatchPollNotifications(events, makeConfig({ batchThreshold: 4 }));

    expect(createMock).toHaveBeenCalledTimes(3);
    expect(createMock).toHaveBeenNthCalledWith(1, 'qbrief:issue:PROJ-1', {
      type: 'basic',
      iconUrl: 'icons/icon-128.png',
      title: 'New: PROJ-1',
      message: 'Login page returns 500',
      buttons: [{ title: 'Open in Jira' }, { title: 'Mark read' }],
    });
    expect(createMock).toHaveBeenNthCalledWith(2, 'qbrief:issue:PROJ-2', {
      type: 'basic',
      iconUrl: 'icons/icon-128.png',
      title: 'Assigned to you: PROJ-2',
      message: 'Database migration review',
      buttons: [{ title: 'Open in Jira' }, { title: 'Mark read' }],
    });
    expect(createMock).toHaveBeenNthCalledWith(3, 'qbrief:issue:PROJ-3', {
      type: 'basic',
      iconUrl: 'icons/icon-128.png',
      title: 'PROJ-3 → In Progress',
      message: 'Update API docs',
      buttons: [{ title: 'Open in Jira' }, { title: 'Mark read' }],
    });
  });

  it('batches into a single summary notification when events.length > batchThreshold', async () => {
    const events: NotificationEvent[] = ['PROJ-1', 'PROJ-2', 'PROJ-3', 'PROJ-4', 'PROJ-5'].map(
      (key) => ({
        type: 'new',
        issue: makeIssue(key),
        queueId: 'q-1',
        queueName: 'Queue',
      }),
    );

    await dispatchPollNotifications(events, makeConfig({ batchThreshold: 4 }));

    expect(createMock).toHaveBeenCalledTimes(1);
    const [id, options] = createMock.mock.calls[0];
    expect(id).toMatch(/^qbrief:batch:\d+$/);
    expect(options).toEqual({
      type: 'basic',
      iconUrl: 'icons/icon-128.png',
      title: 'Q Brief: 5 issue updates',
      message: 'PROJ-1, PROJ-2, PROJ-3 and 2 more',
      buttons: [{ title: 'Open Jira' }, { title: 'Mark all read' }],
    });
  });
});
