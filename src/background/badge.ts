import {
  filterIssuesByEnabledSpaces,
  isSpaceEnabled,
  type LocalStorageSchema,
  type SyncStorageSchema,
} from '../core/storage/schema.ts';

export interface BadgeState {
  text: string;
  color: string;
  textColor: string;
  title: string;
}

const COLOR_ACTIVE = '#0C66E4';
const COLOR_AUTH_REQUIRED = '#CA3521';
const COLOR_WARNING = '#E2B203';
const COLOR_MUTED = '#626F86';
const TEXT_LIGHT = '#FFFFFF';
const TEXT_DARK = '#172B4D';

function formatBadgeCount(count: number): string {
  if (count <= 0) {
    return '';
  }
  if (count > 99) {
    return '99+';
  }
  return String(count);
}

function computeQueueCount(
  syncConfig: SyncStorageSchema,
  localState: LocalStorageSchema,
): number {
  const eligibleQueues = syncConfig.queues.filter((q) => q.enabled && q.includeInBadge);
  const spaces = syncConfig.spaces;

  if (syncConfig.ui.badgeMode === 'unread') {
    const unreadSet = new Set(localState.unreadKeys);
    if (unreadSet.size === 0) {
      return 0;
    }
    const matchedUnread = new Set<string>();
    for (const queue of eligibleQueues) {
      const snapshot = localState.snapshots[queue.id];
      if (!snapshot) {
        continue;
      }
      for (const issue of snapshot.issues) {
        if (unreadSet.has(issue.key) && isSpaceEnabled(spaces, issue.projectKey)) {
          matchedUnread.add(issue.key);
        }
      }
    }
    return matchedUnread.size;
  }

  const hasDisabledSpaces = Array.isArray(spaces) && spaces.some((space) => !space.enabled);
  let total = 0;
  for (const queue of eligibleQueues) {
    const snapshot = localState.snapshots[queue.id];
    if (!snapshot) {
      continue;
    }
    if (hasDisabledSpaces) {
      total += filterIssuesByEnabledSpaces(snapshot.issues, spaces).length;
    } else {
      total += Math.max(0, snapshot.totalCount);
    }
  }
  return total;
}

export function computeBadgeState(
  syncConfig: SyncStorageSchema,
  localState: LocalStorageSchema,
): BadgeState {
  if (!syncConfig.site) {
    return {
      text: '',
      color: COLOR_ACTIVE,
      textColor: TEXT_LIGHT,
      title: 'Q Brief: Not configured',
    };
  }

  const { status, lastError } = localState.syncState;

  if (status === 'auth_required') {
    return {
      text: '!',
      color: COLOR_AUTH_REQUIRED,
      textColor: TEXT_LIGHT,
      title: 'Q Brief: Sign in to Jira required',
    };
  }

  if (status === 'rate_limited') {
    const detail = lastError?.message ? `: ${lastError.message}` : ', retrying automatically';
    return {
      text: '!',
      color: COLOR_WARNING,
      textColor: TEXT_DARK,
      title: `Q Brief: Rate limited${detail}`,
    };
  }

  if (status === 'error') {
    const detail = lastError?.message ? `: ${lastError.message}` : '';
    return {
      text: '!',
      color: COLOR_WARNING,
      textColor: TEXT_DARK,
      title: `Q Brief: Sync error${detail}`,
    };
  }

  const count = computeQueueCount(syncConfig, localState);
  const formattedCount = formatBadgeCount(count);

  if (status === 'paused_off_hours') {
    if (syncConfig.workHours.offHoursBadge === 'hide') {
      return {
        text: '',
        color: COLOR_MUTED,
        textColor: TEXT_LIGHT,
        title: 'Q Brief: Paused (outside work hours)',
      };
    }
    return {
      text: formattedCount,
      color: COLOR_MUTED,
      textColor: TEXT_LIGHT,
      title:
        count > 0
          ? `Q Brief: ${count} issue${count === 1 ? '' : 's'} (outside work hours)`
          : 'Q Brief: Paused (outside work hours)',
    };
  }

  const modeLabel = syncConfig.ui.badgeMode === 'unread' ? 'unread ' : '';
  const title =
    count > 0
      ? `Q Brief: ${count} ${modeLabel}issue${count === 1 ? '' : 's'}`
      : 'Q Brief: Up to date';

  return {
    text: formattedCount,
    color: COLOR_ACTIVE,
    textColor: TEXT_LIGHT,
    title,
  };
}

export async function applyBadge(
  syncConfig: SyncStorageSchema,
  localState: LocalStorageSchema,
): Promise<BadgeState> {
  const state = computeBadgeState(syncConfig, localState);
  if (!chrome?.action) {
    return state;
  }

  try {
    const tasks: Promise<unknown>[] = [
      chrome.action.setBadgeText({ text: state.text }),
      chrome.action.setBadgeBackgroundColor({ color: state.color }),
      chrome.action.setTitle({ title: state.title }),
    ];
    if (typeof chrome.action.setBadgeTextColor === 'function') {
      tasks.push(chrome.action.setBadgeTextColor({ color: state.textColor }));
    }
    await Promise.all(tasks);
  } catch (err) {
    console.error('[Q Brief] Failed to update extension badge:', err);
  }

  return state;
}
