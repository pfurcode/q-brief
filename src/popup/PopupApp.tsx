import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { Settings } from 'lucide-react';
import { I18nProvider } from '../core/i18n/index.tsx';
import { sendRuntimeMessage } from '../core/messaging/bus.ts';
import { updateSyncConfig } from '../core/storage/repo.ts';
import {
  filterIssuesByEnabledSpaces,
  isSpaceEnabled,
  normalizeSiteUrl,
  type IssueSummary,
} from '../core/storage/schema.ts';
import { AdsIconButton } from '../ui/components/ads/index.ts';
import { AuthBanner } from '../ui/components/AuthBanner.tsx';
import {
  IssueContextMenu,
  type IssueContextMenuState,
} from '../ui/components/IssueContextMenu.tsx';
import { IssueDetail } from '../ui/components/IssueDetail.tsx';
import { QueueManagerPanel } from '../ui/components/QueueManagerPanel.tsx';
import { QuickConnectCard } from '../ui/components/QuickConnectCard.tsx';
import { ToastRegion, type ToastItem, type ToastTone } from '../ui/components/ToastRegion.tsx';
import { useQBriefState } from '../ui/hooks/useQBriefState.ts';
import { useSiteBranding } from '../ui/hooks/useSiteBranding.ts';
import {
  ALL_QUEUES_ID,
  filterAndSortIssues,
  ISSUE_KEY_RE,
  mergeAllQueueIssues,
  SORT_OPTIONS,
  type QuickFilter,
  type SortField,
} from '../ui/utils/issueList.ts';
import { EmptyTicketPane } from './components/EmptyTicketPane.tsx';
import { QueueFilterBar } from './components/QueueFilterBar.tsx';
import { QueueIssueList } from './components/QueueIssueList.tsx';
import { MANAGE_QUEUES_OPTION_VALUE, QueueRailHeader } from './components/QueueRailHeader.tsx';
import { QueueSyncFooter } from './components/QueueSyncFooter.tsx';

const LAST_QUEUE_STORAGE_KEY = 'qbrief_last_queue';
const LAST_SORT_STORAGE_KEY = 'qbrief_last_sort';
const VALID_SORT_FIELDS = new Set<SortField>(SORT_OPTIONS.map((opt) => opt.value));

function readStoredQueueId(): string | null {
  try {
    const value = window.localStorage.getItem(LAST_QUEUE_STORAGE_KEY);
    return value && value.trim() ? value : null;
  } catch {
    return null;
  }
}

function readStoredSortBy(): SortField {
  try {
    const value = window.localStorage.getItem(LAST_SORT_STORAGE_KEY);
    if (value && VALID_SORT_FIELDS.has(value as SortField)) {
      return value as SortField;
    }
  } catch {
    // ignore storage access errors
  }
  return 'updated';
}

function writeStoredPreference(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // ignore storage access errors
  }
}

export function PopupApp() {
  const state = useQBriefState();
  return (
    <I18nProvider setting={state.sync.ui.locale}>
      <PopupContent state={state} />
    </I18nProvider>
  );
}

function PopupContent({ state }: { state: ReturnType<typeof useQBriefState> }) {
  const { sync, local, loading, refreshing, refreshNow, markRead, markAllRead } = state;
  const [selectedQueueId, setSelectedQueueId] = useState<string | null>(() => readStoredQueueId());
  const [selectedIssueKey, setSelectedIssueKey] = useState<string | null>(null);
  const [issueHistory, setIssueHistory] = useState<string[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [quickFilter, setQuickFilter] = useState<QuickFilter>('all');
  const [sortBy, setSortBy] = useState<SortField>(() => readStoredSortBy());
  const [currentPage, setCurrentPage] = useState(1);
  const [loadingMore, setLoadingMore] = useState(false);
  const [managingQueues, setManagingQueues] = useState(false);
  const [railTransition, setRailTransition] = useState<'none' | 'enter' | 'return'>('none');
  const [railCollapsed, setRailCollapsed] = useState(false);
  const [contextMenu, setContextMenu] = useState<IssueContextMenuState | null>(null);
  const [toast, setToast] = useState<ToastItem | null>(null);
  const [flashedIssueKey, setFlashedIssueKey] = useState<string | null>(null);
  const toastSeqRef = useRef(0);
  const flashTimerRef = useRef<number | null>(null);
  const railRef = useRef<HTMLElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = railRef.current;
    if (el && 'inert' in el) {
      el.inert = railCollapsed;
    }
  }, [railCollapsed]);

  useEffect(() => {
    return () => {
      if (flashTimerRef.current !== null) {
        window.clearTimeout(flashTimerRef.current);
      }
    };
  }, []);

  const showToast = useCallback((message: string, tone: ToastTone = 'success') => {
    const id = ++toastSeqRef.current;
    setToast({ id, message, tone });
  }, []);

  const flashIssueRow = useCallback((issueKey: string) => {
    setFlashedIssueKey(issueKey);
    if (flashTimerRef.current !== null) {
      window.clearTimeout(flashTimerRef.current);
    }
    flashTimerRef.current = window.setTimeout(() => {
      setFlashedIssueKey((cur) => (cur === issueKey ? null : cur));
    }, 680);
  }, []);

  const openQueueManager = useCallback(() => {
    setRailTransition('enter');
    setManagingQueues(true);
  }, []);

  const closeQueueManager = useCallback(() => {
    setRailTransition('return');
    setManagingQueues(false);
  }, []);

  const enabledQueues = useMemo(
    () => sync.queues.filter((queue) => queue.enabled),
    [sync.queues],
  );

  const activeQueueId = useMemo(() => {
    if (selectedQueueId === ALL_QUEUES_ID && enabledQueues.length > 1) {
      return ALL_QUEUES_ID;
    }
    if (selectedQueueId && enabledQueues.some((q) => q.id === selectedQueueId)) {
      return selectedQueueId;
    }
    if (
      sync.ui.defaultQueueId &&
      enabledQueues.some((q) => q.id === sync.ui.defaultQueueId)
    ) {
      return sync.ui.defaultQueueId;
    }
    return enabledQueues[0]?.id ?? null;
  }, [selectedQueueId, enabledQueues, sync.ui.defaultQueueId]);

  const isAllQueues = activeQueueId === ALL_QUEUES_ID;
  const activeQueue = useMemo(
    () => (isAllQueues ? null : (enabledQueues.find((q) => q.id === activeQueueId) ?? null)),
    [enabledQueues, activeQueueId, isAllQueues],
  );
  const activeSnapshot = !isAllQueues && activeQueueId ? local.snapshots[activeQueueId] : undefined;
  const allMergedIssues = useMemo(
    () => (enabledQueues.length > 1 ? mergeAllQueueIssues(enabledQueues, local.snapshots) : []),
    [enabledQueues, local.snapshots],
  );
  const spaces = useMemo(() => sync.spaces ?? [], [sync.spaces]);
  const siteBranding = useSiteBranding(sync.site);
  const rawIssues = useMemo(
    () => (isAllQueues ? allMergedIssues : (activeSnapshot?.issues ?? [])),
    [isAllQueues, allMergedIssues, activeSnapshot],
  );
  const spaceFilteredIssues = useMemo(
    () => filterIssuesByEnabledSpaces(rawIssues, spaces),
    [rawIssues, spaces],
  );
  const hiddenBySpacesCount = rawIssues.length - spaceFilteredIssues.length;
  const allHiddenBySpaces = rawIssues.length > 0 && spaceFilteredIssues.length === 0;
  const allSpacesFilteredCount = useMemo(
    () => filterIssuesByEnabledSpaces(allMergedIssues, spaces).length,
    [allMergedIssues, spaces],
  );
  const unreadSet = useMemo(() => new Set(local.unreadKeys), [local.unreadKeys]);

  const visibleIssues = useMemo(
    () =>
      filterAndSortIssues({
        issues: spaceFilteredIssues,
        query: searchQuery,
        quickFilter,
        sortBy,
        unreadSet,
        currentUserId: local.currentUser?.accountId,
      }),
    [
      spaceFilteredIssues,
      searchQuery,
      quickFilter,
      sortBy,
      unreadSet,
      local.currentUser?.accountId,
    ],
  );

  const pageSize = Math.max(1, sync.ui.display.pageSize ?? 25);
  const totalPages = Math.max(1, Math.ceil(visibleIssues.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);

  useEffect(() => {
    setCurrentPage(1);
  }, [activeQueueId, searchQuery, quickFilter, sortBy, pageSize]);

  useEffect(() => {
    setCurrentPage((p) => (p > totalPages ? totalPages : p));
  }, [totalPages]);

  const pagedIssues = useMemo(
    () => visibleIssues.slice((safePage - 1) * pageSize, safePage * pageSize),
    [visibleIssues, safePage, pageSize],
  );

  const quickFilterCounts = useMemo(() => {
    let unread = 0;
    let unassigned = 0;
    let mine = 0;
    const currentUserId = local.currentUser?.accountId;
    for (const issue of spaceFilteredIssues) {
      if (unreadSet.has(issue.key)) unread += 1;
      if (issue.assignee == null) unassigned += 1;
      if (currentUserId && issue.assignee?.accountId === currentUserId) mine += 1;
    }
    return { all: spaceFilteredIssues.length, unread, unassigned, mine };
  }, [spaceFilteredIssues, unreadSet, local.currentUser?.accountId]);

  const handleEnableAllSpaces = useCallback(async () => {
    await updateSyncConfig((prev) => ({
      ...prev,
      spaces: (prev.spaces ?? []).map((s) => ({ ...s, enabled: true })),
    }));
  }, []);

  const activeQueueUnreadCount = quickFilterCounts.unread;
  const hasActiveFilters = Boolean(searchQuery.trim() || quickFilter !== 'all');

  const directIssueKey = useMemo(() => {
    const candidate = searchQuery.trim().toUpperCase();
    if (!ISSUE_KEY_RE.test(candidate)) return null;
    if (visibleIssues.some((issue) => issue.key.toUpperCase() === candidate)) return null;
    return candidate;
  }, [searchQuery, visibleIssues]);

  const effectiveIssueKey = useMemo(() => {
    if (selectedIssueKey) {
      let matched = rawIssues.find((issue) => issue.key === selectedIssueKey);
      if (!matched) {
        for (const snapshot of Object.values(local.snapshots)) {
          matched = snapshot.issues.find((issue) => issue.key === selectedIssueKey);
          if (matched) break;
        }
      }
      if (!matched || isSpaceEnabled(spaces, matched.projectKey)) {
        return selectedIssueKey;
      }
    }
    return visibleIssues[0]?.key ?? null;
  }, [selectedIssueKey, rawIssues, local.snapshots, spaces, visibleIssues]);

  const selectedIssue = useMemo<IssueSummary | null>(() => {
    if (!effectiveIssueKey) return null;
    if (activeQueueId && !isAllQueues) {
      const inActive = local.snapshots[activeQueueId]?.issues.find(
        (i) => i.key === effectiveIssueKey,
      );
      if (inActive) return inActive;
    }
    for (const snapshot of Object.values(local.snapshots)) {
      const found = snapshot.issues.find((i) => i.key === effectiveIssueKey);
      if (found) return found;
    }
    return null;
  }, [effectiveIssueKey, activeQueueId, isAllQueues, local.snapshots]);

  const openIssueInPopup = useCallback(
    (issueKey: string, pushHistory = false) => {
      setSelectedIssueKey((prev) => {
        const currentKey = prev ?? effectiveIssueKey;
        if (pushHistory && currentKey && currentKey !== issueKey) {
          setIssueHistory((hist) => [...hist.slice(-19), currentKey]);
        } else if (!pushHistory) {
          setIssueHistory([]);
        }
        return issueKey;
      });
      if (unreadSet.has(issueKey)) {
        void markRead([issueKey]);
      }
    },
    [effectiveIssueKey, markRead, unreadSet],
  );

  const handleBackFromDetail = useCallback(() => {
    setIssueHistory((hist) => {
      if (hist.length > 0) {
        const prevKey = hist[hist.length - 1];
        setSelectedIssueKey(prevKey);
        return hist.slice(0, -1);
      }
      setSelectedIssueKey(null);
      return [];
    });
  }, []);

  const handleRowContextMenu = useCallback(
    (target: IssueSummary, e: React.MouseEvent<HTMLDivElement>) => {
      setContextMenu({ issue: target, x: e.clientX, y: e.clientY });
    },
    [],
  );

  const handleLoadMore = async () => {
    if (!activeQueueId || isAllQueues || loadingMore || !activeSnapshot?.nextPageToken) return;
    setLoadingMore(true);
    try {
      const res = await sendRuntimeMessage({ type: 'LOAD_MORE_QUEUE', queueId: activeQueueId });
      if (!res.ok) {
        showToast(res.error.message || 'Could not load more issues.', 'error');
      }
    } finally {
      setLoadingMore(false);
    }
  };

  const handleListKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    const container = listRef.current;
    if (!container) return;
    const rows = Array.from(container.querySelectorAll<HTMLElement>('[data-issue-row="true"]'));
    if (rows.length === 0) return;
    const currentIdx = rows.indexOf(document.activeElement as HTMLElement);
    if (currentIdx === -1) return;
    event.preventDefault();
    const nextIdx =
      event.key === 'ArrowDown'
        ? Math.min(rows.length - 1, currentIdx + 1)
        : Math.max(0, currentIdx - 1);
    const nextRow = rows[nextIdx];
    if (nextRow) {
      nextRow.focus();
      nextRow.scrollIntoView({ block: 'nearest' });
    }
  };

  const handleOpenSettings = () => {
    chrome.runtime.openOptionsPage();
  };

  const openQueueInJiraUrl = useMemo(() => {
    if (!sync.site?.baseUrl) return null;
    let normalizedBase: string;
    try {
      normalizedBase = normalizeSiteUrl(sync.site.baseUrl);
    } catch {
      return null;
    }
    if (activeQueue?.jql?.trim()) {
      return `${normalizedBase}/issues/?jql=${encodeURIComponent(activeQueue.jql.trim())}`;
    }
    return normalizedBase;
  }, [sync.site?.baseUrl, activeQueue]);

  const handleOpenQueueInJira = () => {
    if (!openQueueInJiraUrl) return;
    if (typeof chrome !== 'undefined' && chrome.tabs?.create) {
      void chrome.tabs.create({ url: openQueueInJiraUrl });
    } else {
      window.open(openQueueInJiraUrl, '_blank', 'noopener,noreferrer');
    }
  };

  const syncStatusDotColor = useMemo(() => {
    if (refreshing || local.syncState.status === 'syncing') {
      return 'var(--ds-background-brand-bold, #0c66e4)';
    }
    if (local.syncState.status === 'auth_required' || local.syncState.status === 'error') {
      return 'var(--ds-icon-danger, #c9372c)';
    }
    if (
      local.syncState.status === 'rate_limited' ||
      local.syncState.status === 'paused_off_hours'
    ) {
      return 'var(--ds-icon-warning, #cf9f02)';
    }
    return local.syncState.lastSyncAt
      ? 'var(--ds-icon-success, #22a06b)'
      : 'var(--ds-icon-subtle, #626f86)';
  }, [refreshing, local.syncState.status, local.syncState.lastSyncAt]);

  const isUnconfigured = !loading && !sync.site;

  if (isUnconfigured) {
    return (
      <div
        className="w-[420px] min-h-[460px] flex flex-col overflow-hidden"
        style={{
          backgroundColor: 'var(--ds-surface)',
          color: 'var(--ds-text)',
        }}
      >
        <header
          className="h-[46px] flex items-center justify-between gap-2 px-[var(--ticket-inset)] border-b shrink-0"
          style={{
            backgroundColor: 'var(--ds-surface-sunken)',
            borderColor: 'var(--ds-border)',
          }}
        >
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-[14px] font-semibold leading-none tracking-[-0.01em] truncate">
              Q Brief
            </span>
          </div>

          <AdsIconButton
            appearance="subtle"
            className="gridline-icon-trail"
            onClick={handleOpenSettings}
            label="Open Settings"
            icon={<Settings className="w-4 h-4 shrink-0" strokeWidth={1.85} aria-hidden="true" />}
          />
        </header>

        <QuickConnectCard onOpenSettings={handleOpenSettings} />
      </div>
    );
  }

  return (
    <div
      className="w-[800px] h-[600px] flex flex-row overflow-hidden"
      style={{
        backgroundColor: 'var(--ds-surface)',
        color: 'var(--ds-text)',
      }}
    >
      {/* Column 1: Queue Rail */}
      <aside
        ref={railRef}
        aria-label="Queue"
        aria-hidden={railCollapsed || undefined}
        data-collapsed={railCollapsed ? 'true' : undefined}
        className="qbrief-rail shrink-0 border-r flex flex-col min-h-0 overflow-hidden"
        style={{
          backgroundColor: 'var(--ds-surface-sunken)',
          borderColor: 'var(--ds-border)',
        }}
      >
        <div className="w-[252px] h-full flex flex-col min-h-0">
          {managingQueues ? (
            <div
              key="queue-manager-view"
              className={`flex flex-col flex-1 min-h-0 overflow-hidden ${
                railTransition === 'enter' ? 'qbrief-drawer-enter' : ''
              }`}
            >
              <QueueManagerPanel
                syncConfig={sync}
                snapshots={local.snapshots}
                activeQueueId={isAllQueues ? null : activeQueueId}
                onSelectQueue={(queueId) => {
                  setSelectedQueueId(queueId);
                  writeStoredPreference(LAST_QUEUE_STORAGE_KEY, queueId);
                  setSelectedIssueKey(null);
                  setIssueHistory([]);
                  closeQueueManager();
                }}
                onClose={closeQueueManager}
              />
            </div>
          ) : (
            <div
              key="queue-list-view"
              className={`flex flex-col flex-1 min-h-0 overflow-hidden ${
                railTransition === 'return' ? 'qbrief-drawer-return' : ''
              }`}
            >
              <QueueRailHeader
                siteBranding={siteBranding}
                enabledQueues={enabledQueues}
                activeQueueId={activeQueueId}
                allSpacesFilteredCount={allSpacesFilteredCount}
                snapshots={local.snapshots}
                spaces={spaces}
                activeQueueUnreadCount={activeQueueUnreadCount}
                onSelectQueue={(nextQueueId) => {
                  if (nextQueueId === MANAGE_QUEUES_OPTION_VALUE) {
                    openQueueManager();
                    return;
                  }
                  setSelectedQueueId(nextQueueId);
                  writeStoredPreference(LAST_QUEUE_STORAGE_KEY, nextQueueId);
                  setSelectedIssueKey(null);
                  setIssueHistory([]);
                }}
                onMarkAllRead={() => {
                  const count = activeQueueUnreadCount;
                  void markAllRead(isAllQueues ? undefined : (activeQueueId ?? undefined));
                  showToast(
                    count === 1 ? 'Marked 1 ticket read' : `Marked ${count} tickets read`,
                  );
                }}
              />

              <AuthBanner
                syncState={local.syncState}
                siteBaseUrl={sync.site?.baseUrl}
                authMode={sync.site?.authMode}
                onOpenSettings={handleOpenSettings}
                onRetry={() =>
                  void refreshNow(isAllQueues ? undefined : (activeQueueId ?? undefined))
                }
                retrying={refreshing}
              />

              <QueueFilterBar
                searchQuery={searchQuery}
                onSearchChange={setSearchQuery}
                directIssueKey={directIssueKey}
                onOpenDirectIssue={(key) => openIssueInPopup(key)}
                listRef={listRef}
                refreshing={refreshing}
                onRefresh={() =>
                  void refreshNow(isAllQueues ? undefined : (activeQueueId ?? undefined))
                }
                quickFilter={quickFilter}
                onQuickFilterChange={setQuickFilter}
                quickFilterCounts={quickFilterCounts}
                sortBy={sortBy}
                onSortChange={(nextSort) => {
                  setSortBy(nextSort);
                  writeStoredPreference(LAST_SORT_STORAGE_KEY, nextSort);
                }}
              />

              <QueueIssueList
                listRef={listRef}
                loading={loading}
                enabledQueuesCount={enabledQueues.length}
                visibleIssues={pagedIssues}
                totalVisibleCount={visibleIssues.length}
                currentPage={safePage}
                totalPages={totalPages}
                pageSize={pageSize}
                rawIssuesCount={rawIssues.length}
                directIssueKey={directIssueKey}
                allHiddenBySpaces={allHiddenBySpaces}
                hasActiveFilters={hasActiveFilters}
                siteBaseUrl={sync.site?.baseUrl}
                unreadSet={unreadSet}
                effectiveIssueKey={effectiveIssueKey}
                flashedIssueKey={flashedIssueKey}
                displayOptions={sync.ui.display}
                isAllQueues={isAllQueues}
                hasNextPage={Boolean(activeSnapshot?.nextPageToken)}
                loadingMore={loadingMore}
                onOpenQueueManager={openQueueManager}
                onEnableAllSpaces={() => void handleEnableAllSpaces()}
                onClearFilters={() => {
                  setSearchQuery('');
                  setQuickFilter('all');
                }}
                onOpenIssue={openIssueInPopup}
                onContextMenu={handleRowContextMenu}
                onNotify={showToast}
                onLoadMore={() => void handleLoadMore()}
                onPageChange={setCurrentPage}
                onListKeyDown={handleListKeyDown}
              />

              <QueueSyncFooter
                onOpenSettings={handleOpenSettings}
                refreshing={refreshing}
                syncState={local.syncState}
                syncStatusDotColor={syncStatusDotColor}
                visibleCount={visibleIssues.length}
                loadedCount={spaceFilteredIssues.length}
                totalCount={
                  hiddenBySpacesCount > 0
                    ? spaceFilteredIssues.length
                    : isAllQueues
                      ? spaceFilteredIssues.length
                      : (activeSnapshot?.totalCount ?? spaceFilteredIssues.length)
                }
                isFiltered={Boolean(
                  searchQuery.trim() || quickFilter !== 'all' || hiddenBySpacesCount > 0,
                )}
              />
            </div>
          )}
        </div>
      </aside>

      {/* Column 2: Ticket Workspace */}
      <section
        aria-label="Ticket"
        className="flex-1 min-w-0 flex flex-col min-h-0 overflow-hidden"
        style={{
          backgroundColor: 'var(--ds-surface)',
        }}
      >
        {effectiveIssueKey ? (
          <IssueDetail
            issueKey={effectiveIssueKey}
            initialIssue={selectedIssue}
            siteBaseUrl={sync.site?.baseUrl}
            currentUser={local.currentUser}
            isJsmContext={activeQueue?.kind === 'jsm_queue'}
            jsmAvailable={local.currentUser?.jsmAvailable ?? false}
            initialDraft={local.commentDrafts[effectiveIssueKey] ?? ''}
            configuredCustomFields={sync.customFields}
            displayOptions={sync.ui.display}
            assetLabels={local.assetLabels}
            fieldAssetIds={local.fieldAssetIds}
            showBackButton={issueHistory.length > 0}
            showOpenButton={true}
            railCollapsed={railCollapsed}
            onToggleRail={() => setRailCollapsed((prev) => !prev)}
            backLabel={
              issueHistory.length > 0 ? issueHistory[issueHistory.length - 1] : undefined
            }
            onNotify={showToast}
            onIssueMutated={flashIssueRow}
            onNavigateIssue={(targetKey) => openIssueInPopup(targetKey, true)}
            onBack={handleBackFromDetail}
          />
        ) : (
          <EmptyTicketPane
            railCollapsed={railCollapsed}
            onExpandRail={() => setRailCollapsed(false)}
            openQueueInJiraUrl={openQueueInJiraUrl}
            hasQueueJql={Boolean(activeQueue?.jql)}
            onOpenQueueInJira={handleOpenQueueInJira}
          />
        )}
      </section>

      <IssueContextMenu
        menu={contextMenu}
        siteBaseUrl={sync.site?.baseUrl}
        currentUser={local.currentUser}
        isUnread={contextMenu ? unreadSet.has(contextMenu.issue.key) : false}
        onClose={() => setContextMenu(null)}
        onNotify={showToast}
        onMarkRead={(issue) => {
          void markRead([issue.key]);
          showToast(`Marked ${issue.key} read`, 'info');
        }}
        onAssignToMe={(issue) => {
          if (!local.currentUser) return;
          void sendRuntimeMessage({
            type: 'ASSIGN_ISSUE',
            issueKey: issue.key,
            accountId: local.currentUser.accountId,
            assignee: {
              accountId: local.currentUser.accountId,
              displayName: local.currentUser.displayName,
              ...(local.currentUser.avatarUrl ? { avatarUrl: local.currentUser.avatarUrl } : {}),
            },
          }).then((res) => {
            if (res.ok) {
              flashIssueRow(issue.key);
              showToast(`Assigned ${issue.key} to you`);
            } else {
              showToast(res.error.message || `Could not assign ${issue.key}.`, 'error');
            }
          });
        }}
        onUnassign={(issue) => {
          void sendRuntimeMessage({
            type: 'ASSIGN_ISSUE',
            issueKey: issue.key,
            accountId: null,
          }).then((res) => {
            if (res.ok) {
              flashIssueRow(issue.key);
              showToast(`Unassigned ${issue.key}`, 'info');
            } else {
              showToast(res.error.message || `Could not unassign ${issue.key}.`, 'error');
            }
          });
        }}
      />

      <ToastRegion toast={toast} onDismiss={() => setToast(null)} />
    </div>
  );
}
