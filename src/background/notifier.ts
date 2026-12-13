import {
  isSpaceEnabled,
  type IssueSummary,
  type NotificationConfig,
  type QueueConfig,
  type QueueSnapshot,
  type SpaceConfig,
} from '../core/storage/schema.ts';

export type NotificationEventType = 'reassigned_to_me' | 'new' | 'status_changed';

export interface NotificationEvent {
  type: NotificationEventType;
  issue: IssueSummary;
  queueId: string;
  queueName: string;
  previousStatusName?: string;
}

export interface ComputePollNotificationsParams {
  queues: QueueConfig[];
  previousSnapshots: Record<string, QueueSnapshot>;
  nextSnapshots: Record<string, QueueSnapshot>;
  config: NotificationConfig;
  currentUserAccountId?: string;
  spaces?: readonly SpaceConfig[];
}

const DEFAULT_BATCH_THRESHOLD = 3;
const BATCH_PREVIEW_COUNT = 3;
const NOTIFICATION_ICON_URL = 'icons/icon-128.png';

const EVENT_PRIORITY: Record<NotificationEventType, number> = {
  reassigned_to_me: 3,
  new: 2,
  status_changed: 1,
};

function detectIssueEvent(
  prevIssue: IssueSummary | undefined,
  nextIssue: IssueSummary,
  queue: QueueConfig,
  config: NotificationConfig,
  currentUserAccountId?: string,
): NotificationEvent | null {
  if (!prevIssue) {
    if (!config.onNewIssue) {
      return null;
    }
    return {
      type: 'new',
      issue: nextIssue,
      queueId: queue.id,
      queueName: queue.name,
    };
  }

  if (
    config.onReassignedToMe &&
    currentUserAccountId &&
    nextIssue.assignee?.accountId === currentUserAccountId &&
    prevIssue.assignee?.accountId !== currentUserAccountId
  ) {
    return {
      type: 'reassigned_to_me',
      issue: nextIssue,
      queueId: queue.id,
      queueName: queue.name,
    };
  }

  if (config.onStatusChanged && prevIssue.status.name !== nextIssue.status.name) {
    return {
      type: 'status_changed',
      issue: nextIssue,
      queueId: queue.id,
      queueName: queue.name,
      previousStatusName: prevIssue.status.name,
    };
  }

  return null;
}

export function computePollNotifications(
  params: ComputePollNotificationsParams,
): NotificationEvent[] {
  const { queues, previousSnapshots, nextSnapshots, config, currentUserAccountId, spaces } = params;

  if (!config.enabled) {
    return [];
  }

  const eventsByKey = new Map<string, NotificationEvent>();

  for (const queue of queues) {
    if (!queue.enabled || queue.notify === false) {
      continue;
    }

    const previousSnapshot = previousSnapshots[queue.id];
    const nextSnapshot = nextSnapshots[queue.id];

    // Skip queues with no prior snapshot (initial sync) or no new snapshot
    if (!previousSnapshot || !nextSnapshot || previousSnapshot === nextSnapshot) {
      continue;
    }

    const prevIssueMap = new Map<string, IssueSummary>();
    for (const issue of previousSnapshot.issues) {
      prevIssueMap.set(issue.key, issue);
    }

    for (const nextIssue of nextSnapshot.issues) {
      if (!isSpaceEnabled(spaces, nextIssue.projectKey)) {
        continue;
      }
      const candidate = detectIssueEvent(
        prevIssueMap.get(nextIssue.key),
        nextIssue,
        queue,
        config,
        currentUserAccountId,
      );
      if (!candidate) {
        continue;
      }

      const existing = eventsByKey.get(nextIssue.key);
      if (!existing || EVENT_PRIORITY[candidate.type] > EVENT_PRIORITY[existing.type]) {
        eventsByKey.set(nextIssue.key, candidate);
      }
    }
  }

  return Array.from(eventsByKey.values());
}

function formatIndividualTitle(event: NotificationEvent): string {
  switch (event.type) {
    case 'new':
      return `New: ${event.issue.key}`;
    case 'reassigned_to_me':
      return `Assigned to you: ${event.issue.key}`;
    case 'status_changed':
      return `${event.issue.key} → ${event.issue.status.name}`;
  }
}

export async function dispatchPollNotifications(
  events: NotificationEvent[],
  config: NotificationConfig,
): Promise<void> {
  if (
    !config.enabled ||
    events.length === 0 ||
    typeof chrome === 'undefined' ||
    !chrome.notifications?.create
  ) {
    return;
  }

  const threshold =
    Number.isFinite(config.batchThreshold) && config.batchThreshold > 0
      ? Math.floor(config.batchThreshold)
      : DEFAULT_BATCH_THRESHOLD;

  if (events.length >= threshold) {
    const previewKeys = events.slice(0, BATCH_PREVIEW_COUNT).map((e) => e.issue.key);
    const remaining = events.length - previewKeys.length;
    const message =
      remaining > 0 ? `${previewKeys.join(', ')} and ${remaining} more` : previewKeys.join(', ');

    await Promise.resolve(
      chrome.notifications.create(`qbrief:batch:${Date.now()}`, {
        type: 'basic',
        iconUrl: NOTIFICATION_ICON_URL,
        title: `Q Brief: ${events.length} issue updates`,
        message,
        buttons: [{ title: 'Open Jira' }, { title: 'Mark all read' }],
      }),
    );
    return;
  }

  for (const event of events) {
    await Promise.resolve(
      chrome.notifications.create(`qbrief:issue:${event.issue.key}`, {
        type: 'basic',
        iconUrl: NOTIFICATION_ICON_URL,
        title: formatIndividualTitle(event),
        message: event.issue.summary,
        buttons: [{ title: 'Open in Jira' }, { title: 'Mark read' }],
      }),
    );
  }
}
