import type { RefObject } from 'react';
import { ArrowUpDown, ChevronDown, ListFilter, RefreshCw, Search, X } from 'lucide-react';
import { useI18n } from '../../core/i18n/index.tsx';
import { AdsIconButton, AdsTextField } from '../../ui/components/ads/index.ts';
import {
  QUICK_FILTER_OPTIONS,
  SORT_OPTIONS,
  type QuickFilter,
  type SortField,
} from '../../ui/utils/issueList.ts';

export interface QueueFilterBarProps {
  searchQuery: string;
  onSearchChange: (value: string) => void;
  directIssueKey: string | null;
  onOpenDirectIssue: (issueKey: string) => void;
  listRef: RefObject<HTMLDivElement>;
  refreshing: boolean;
  onRefresh: () => void;
  quickFilter: QuickFilter;
  onQuickFilterChange: (next: QuickFilter) => void;
  quickFilterCounts: Record<QuickFilter, number>;
  sortBy: SortField;
  onSortChange: (next: SortField) => void;
}

export function QueueFilterBar({
  searchQuery,
  onSearchChange,
  directIssueKey,
  onOpenDirectIssue,
  listRef,
  refreshing,
  onRefresh,
  quickFilter,
  onQuickFilterChange,
  quickFilterCounts,
  sortBy,
  onSortChange,
}: QueueFilterBarProps) {
  const { t } = useI18n();

  return (
    <div
      className="flex flex-col gap-2 px-[var(--rail-inset)] py-2 border-b shrink-0"
      style={{
        backgroundColor: 'var(--ds-surface-sunken)',
        borderColor: 'var(--ds-border)',
      }}
    >
      <div className="flex items-center gap-1 min-w-0">
        <AdsTextField
          isCompact
          containerClassName="flex-1 min-w-0"
          value={searchQuery}
          onChange={(e) => onSearchChange(e.currentTarget.value)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') {
              const firstRow = listRef.current?.querySelector<HTMLElement>(
                '[data-issue-row="true"]',
              );
              if (firstRow) {
                e.preventDefault();
                firstRow.focus();
                firstRow.scrollIntoView({ block: 'nearest' });
              }
            } else if (e.key === 'Enter' && directIssueKey) {
              e.preventDefault();
              onOpenDirectIssue(directIssueKey);
            } else if (e.key === 'Escape' && searchQuery) {
              e.preventDefault();
              onSearchChange('');
            }
          }}
          placeholder={t('popup.searchPlaceholder')}
          aria-label={t('popup.searchPlaceholder')}
          elemBeforeInput={
            <span
              className="pl-2 inline-flex items-center pointer-events-none"
              style={{ color: 'var(--ds-icon-subtle)' }}
            >
              <Search className="w-3.5 h-3.5 shrink-0" strokeWidth={1.85} aria-hidden="true" />
            </span>
          }
          elemAfterInput={
            searchQuery ? (
              <span className="pr-0.5 inline-flex items-center">
                <AdsIconButton
                  appearance="subtle"
                  spacing="compact"
                  onClick={() => onSearchChange('')}
                  label={t('popup.clearFilter')}
                  icon={<X className="w-3 h-3 shrink-0" strokeWidth={2} aria-hidden="true" />}
                />
              </span>
            ) : undefined
          }
        />
        <AdsIconButton
          appearance="subtle"
          spacing="compact"
          onClick={onRefresh}
          isDisabled={refreshing}
          label={refreshing ? t('popup.syncingQueue') : t('popup.syncQueue')}
          icon={
            <RefreshCw
              className={`w-3.5 h-3.5 shrink-0 ${refreshing ? 'animate-spin' : ''}`}
              strokeWidth={1.85}
              aria-hidden="true"
            />
          }
        />
      </div>

      <div className="flex items-center justify-between gap-1.5">
        <div className="relative inline-flex items-center min-w-0 flex-1">
          <ListFilter
            className="w-3 h-3 absolute left-1.5 pointer-events-none"
            strokeWidth={1.85}
            style={{
              color:
                quickFilter !== 'all' ? 'var(--ds-icon-brand)' : 'var(--ds-icon-subtle)',
            }}
            aria-hidden="true"
          />
          <select
            aria-label={t('popup.filterIssues')}
            value={quickFilter}
            onChange={(e) => onQuickFilterChange(e.target.value as QuickFilter)}
            className="ads-select w-full min-w-0 h-6 pl-5 pr-5 text-[11px] font-medium leading-none truncate"
          >
            {QUICK_FILTER_OPTIONS.map((opt) => {
              const count = quickFilterCounts[opt.value];
              const showCount = opt.value !== 'all' && count > 0;
              const filterLabel = t(`popup.filter.${opt.value}` as const);
              return (
                <option key={opt.value} value={opt.value}>
                  {showCount ? `${filterLabel} (${count})` : filterLabel}
                </option>
              );
            })}
          </select>
          <ChevronDown
            className="w-3 h-3 absolute right-1.5 pointer-events-none"
            strokeWidth={2}
            style={{ color: 'var(--ds-icon-subtle)' }}
            aria-hidden="true"
          />
        </div>

        <div className="relative inline-flex items-center shrink-0 max-w-[116px]">
          <ArrowUpDown
            className="w-3 h-3 absolute left-1.5 pointer-events-none"
            strokeWidth={1.85}
            style={{ color: 'var(--ds-icon-subtle)' }}
            aria-hidden="true"
          />
          <select
            aria-label={t('popup.sortIssues')}
            value={sortBy}
            onChange={(e) => onSortChange(e.target.value as SortField)}
            className="ads-select w-full h-6 pl-5 pr-5 text-[11px] font-medium leading-none truncate"
          >
            {SORT_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {t(`popup.sort.${opt.value}` as const)}
              </option>
            ))}
          </select>
          <ChevronDown
            className="w-3 h-3 absolute right-1.5 pointer-events-none"
            strokeWidth={2}
            style={{ color: 'var(--ds-icon-subtle)' }}
            aria-hidden="true"
          />
        </div>
      </div>
    </div>
  );
}
