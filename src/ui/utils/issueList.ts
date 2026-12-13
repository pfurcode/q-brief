import type {
  IssueSummary,
  QueueConfig,
  QueueSnapshot,
} from '../../core/storage/schema.ts';

export const ALL_QUEUES_ID = '__all__';
export const ISSUE_KEY_RE = /^[A-Z][A-Z0-9_]+-\d+$/;

export type SortField = 'updated' | 'priority' | 'created' | 'key';
export type QuickFilter = 'all' | 'unread' | 'unassigned' | 'mine';

export const SORT_OPTIONS: { value: SortField; label: string }[] = [
  { value: 'updated', label: 'Updated' },
  { value: 'priority', label: 'Priority' },
  { value: 'created', label: 'Created' },
  { value: 'key', label: 'Key' },
];

export const QUICK_FILTER_OPTIONS: { value: QuickFilter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'unread', label: 'Unread' },
  { value: 'unassigned', label: 'Unassigned' },
  { value: 'mine', label: 'Mine' },
];

function getPriorityRank(name?: string): number {
  const lower = (name ?? '').trim().toLowerCase();
  if (!lower) return 5;
  if (lower.includes('highest') || lower.includes('blocker') || lower.includes('critical') || lower === 'p0' || lower === 'sev0' || lower === 'sev1') {
    return 0;
  }
  if (lower.includes('high') || lower.includes('major') || lower === 'p1' || lower === 'sev2') {
    return 1;
  }
  if (lower.includes('medium') || lower.includes('normal') || lower === 'p2' || lower === 'sev3') {
    return 2;
  }
  if (lower.includes('lowest') || lower.includes('trivial') || lower === 'p4') {
    return 4;
  }
  if (lower.includes('low') || lower.includes('minor') || lower === 'p3') {
    return 3;
  }
  return 5;
}

export function mergeAllQueueIssues(
  enabledQueues: readonly QueueConfig[],
  snapshots: Record<string, QueueSnapshot>,
): IssueSummary[] {
  const seen = new Set<string>();
  const merged: IssueSummary[] = [];
  for (const queue of enabledQueues) {
    const snap = snapshots[queue.id];
    if (!snap) continue;
    for (const issue of snap.issues) {
      if (!seen.has(issue.key)) {
        seen.add(issue.key);
        merged.push(issue);
      }
    }
  }
  return merged;
}

export function filterAndSortIssues(params: {
  issues: IssueSummary[];
  query: string;
  quickFilter: QuickFilter;
  sortBy: SortField;
  unreadSet: Set<string>;
  currentUserId?: string;
}): IssueSummary[] {
  const { issues, query, quickFilter, sortBy, unreadSet, currentUserId } = params;
  const trimmed = query.trim().toLowerCase();

  const filtered = issues.filter((issue) => {
    if (quickFilter === 'unread' && !unreadSet.has(issue.key)) return false;
    if (quickFilter === 'unassigned' && issue.assignee != null) return false;
    if (quickFilter === 'mine' && (!currentUserId || issue.assignee?.accountId !== currentUserId)) {
      return false;
    }
    if (!trimmed) return true;
    return (
      issue.key.toLowerCase().includes(trimmed) ||
      issue.summary.toLowerCase().includes(trimmed) ||
      issue.projectKey.toLowerCase().includes(trimmed) ||
      issue.status.name.toLowerCase().includes(trimmed) ||
      (issue.assignee?.displayName.toLowerCase().includes(trimmed) ?? false)
    );
  });

  filtered.sort((a, b) => {
    if (sortBy === 'priority') {
      const rankDiff = getPriorityRank(a.priority?.name) - getPriorityRank(b.priority?.name);
      if (rankDiff !== 0) return rankDiff;
      return (Date.parse(b.updated) || 0) - (Date.parse(a.updated) || 0);
    }
    if (sortBy === 'key') {
      return a.key.localeCompare(b.key, undefined, { numeric: true, sensitivity: 'base' });
    }
    if (sortBy === 'created') {
      return (Date.parse(b.created) || 0) - (Date.parse(a.created) || 0);
    }
    return (Date.parse(b.updated) || 0) - (Date.parse(a.updated) || 0);
  });

  return filtered;
}

export function formatFooterIssueCount(
  visibleCount: number,
  loadedCount: number,
  totalCount: number,
  isFiltered: boolean,
): string {
  const effectiveTotal = Math.max(totalCount, loadedCount);
  if (isFiltered) {
    return `${visibleCount} of ${loadedCount} loaded`;
  }
  if (loadedCount < effectiveTotal) {
    return `${loadedCount} of ${effectiveTotal} issues`;
  }
  return `${loadedCount} ${loadedCount === 1 ? 'issue' : 'issues'}`;
}
