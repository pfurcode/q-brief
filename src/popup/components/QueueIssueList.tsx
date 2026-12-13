import { useCallback, type KeyboardEvent, type MouseEvent, type RefObject } from 'react';
import { ArrowRight, Inbox, Layers } from 'lucide-react';
import { useI18n } from '../../core/i18n/index.tsx';
import type { DisplayOptions, IssueSummary } from '../../core/storage/schema.ts';
import { AdsButton } from '../../ui/components/ads/index.ts';
import { IssueRow } from '../../ui/components/IssueRow.tsx';
import type { ToastTone } from '../../ui/components/ToastRegion.tsx';

export interface QueueIssueListProps {
  listRef: RefObject<HTMLDivElement>;
  loading: boolean;
  enabledQueuesCount: number;
  visibleIssues: readonly IssueSummary[];
  rawIssuesCount: number;
  directIssueKey: string | null;
  allHiddenBySpaces: boolean;
  hasActiveFilters: boolean;
  siteBaseUrl?: string;
  unreadSet: ReadonlySet<string>;
  effectiveIssueKey: string | null;
  flashedIssueKey: string | null;
  displayOptions: DisplayOptions;
  isAllQueues: boolean;
  hasNextPage: boolean;
  loadingMore: boolean;
  onOpenQueueManager: () => void;
  onEnableAllSpaces: () => void;
  onClearFilters: () => void;
  onOpenIssue: (issueKey: string) => void;
  onContextMenu: (issue: IssueSummary, event: MouseEvent<HTMLDivElement>) => void;
  onNotify: (message: string, tone?: ToastTone) => void;
  onLoadMore: () => void;
  onListKeyDown: (event: KeyboardEvent<HTMLDivElement>) => void;
}

export function QueueIssueList({
  listRef,
  loading,
  enabledQueuesCount,
  visibleIssues,
  rawIssuesCount,
  directIssueKey,
  allHiddenBySpaces,
  hasActiveFilters,
  siteBaseUrl,
  unreadSet,
  effectiveIssueKey,
  flashedIssueKey,
  displayOptions,
  isAllQueues,
  hasNextPage,
  loadingMore,
  onOpenQueueManager,
  onEnableAllSpaces,
  onClearFilters,
  onOpenIssue,
  onContextMenu,
  onNotify,
  onLoadMore,
  onListKeyDown,
}: QueueIssueListProps) {
  const { t } = useI18n();
  const handleRowClick = useCallback(
    (clicked: IssueSummary) => onOpenIssue(clicked.key),
    [onOpenIssue],
  );

  return (
    <div className="qbrief-scroll-shadows flex-1 min-h-0 overflow-y-auto">
      {loading ? (
        <div className="p-2 flex flex-col gap-2">
          {[0, 1, 2, 3, 4].map((idx) => (
            <div key={idx} className="qbrief-shimmer h-[88px] rounded-[6px]" />
          ))}
        </div>
      ) : enabledQueuesCount === 0 ? (
        <div className="p-6 flex flex-col items-center justify-center text-center gap-2.5">
          <Inbox
            className="w-7 h-7 block"
            strokeWidth={1.6}
            style={{ color: 'var(--ds-icon-subtle)' }}
            aria-hidden="true"
          />
          <p className="text-[13px] font-semibold m-0" style={{ color: 'var(--ds-text)' }}>
            {t('popup.noQueuesEnabledTitle')}
          </p>
          <p className="text-[12px] leading-snug m-0" style={{ color: 'var(--ds-text-subtle)' }}>
            {t('popup.noQueuesEnabledHint')}
          </p>
          <AdsButton appearance="primary" spacing="compact" onClick={onOpenQueueManager}>
            {t('popup.manageQueues')}
          </AdsButton>
        </div>
      ) : visibleIssues.length === 0 ? (
        <div className="p-6 flex flex-col items-center justify-center text-center gap-2">
          {directIssueKey ? (
            <AdsButton
              appearance="primary"
              spacing="compact"
              onClick={() => onOpenIssue(directIssueKey)}
              iconAfter={
                <ArrowRight className="w-3.5 h-3.5" strokeWidth={2} aria-hidden="true" />
              }
            >
              {t('popup.openIssueKey', { key: directIssueKey })}
            </AdsButton>
          ) : allHiddenBySpaces ? (
            <>
              <Layers
                className="w-7 h-7 block shrink-0"
                strokeWidth={1.6}
                style={{ color: 'var(--ds-icon-subtle)' }}
                aria-hidden="true"
              />
              <p className="text-[13px] font-medium m-0" style={{ color: 'var(--ds-text)' }}>
                {t('popup.allHiddenBySpacesTitle')}
              </p>
              <p className="text-[12px] m-0" style={{ color: 'var(--ds-text-subtle)' }}>
                {rawIssuesCount === 1
                  ? t('popup.allHiddenBySpacesCountOne', { count: rawIssuesCount })
                  : t('popup.allHiddenBySpacesCountMany', { count: rawIssuesCount })}
              </p>
              <AdsButton appearance="primary" spacing="compact" onClick={onEnableAllSpaces}>
                {t('popup.enableAllSpaces')}
              </AdsButton>
            </>
          ) : (
            <>
              <Inbox
                className="w-7 h-7 block shrink-0"
                strokeWidth={1.6}
                style={{ color: 'var(--ds-icon-subtle)' }}
                aria-hidden="true"
              />
              <p className="text-[13px] font-medium m-0" style={{ color: 'var(--ds-text)' }}>
                {hasActiveFilters ? t('popup.noMatchingTitle') : t('popup.queueClearTitle')}
              </p>
              <p className="text-[12px] m-0" style={{ color: 'var(--ds-text-subtle)' }}>
                {hasActiveFilters ? t('popup.noMatchingHint') : t('popup.noIssuesQueueHint')}
              </p>
              {hasActiveFilters && (
                <AdsButton appearance="default" spacing="compact" onClick={onClearFilters}>
                  {t('popup.clearFilters')}
                </AdsButton>
              )}
            </>
          )}
        </div>
      ) : (
        <div ref={listRef} onKeyDown={onListKeyDown}>
          {directIssueKey && (
            <div
              className="px-3 py-2 border-b flex items-center justify-between gap-2"
              style={{
                backgroundColor: 'var(--ds-background-information)',
                borderColor: 'var(--ds-border)',
              }}
            >
              <span className="text-[12px] min-w-0 truncate" style={{ color: 'var(--ds-text)' }}>
                {t('popup.openDirect', { key: directIssueKey })}
              </span>
              <AdsButton
                appearance="primary"
                spacing="compact"
                onClick={() => onOpenIssue(directIssueKey)}
                iconAfter={<ArrowRight className="w-3 h-3" strokeWidth={2} aria-hidden="true" />}
              >
                {t('common.open')}
              </AdsButton>
            </div>
          )}
          {visibleIssues.map((issue) => (
            <IssueRow
              key={issue.id}
              issue={issue}
              siteBaseUrl={siteBaseUrl}
              isUnread={unreadSet.has(issue.key)}
              isSelected={issue.key === effectiveIssueKey}
              isFlashing={issue.key === flashedIssueKey}
              displayOptions={displayOptions}
              onContextMenu={onContextMenu}
              onNotify={onNotify}
              onClick={handleRowClick}
            />
          ))}
          {!isAllQueues && hasNextPage && (
            <div className="p-2.5 flex justify-center">
              <AdsButton
                appearance="default"
                spacing="compact"
                isLoading={loadingMore}
                isDisabled={loadingMore}
                onClick={onLoadMore}
              >
                {t('popup.loadMore')}
              </AdsButton>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
