import { Loader2, Star, X } from 'lucide-react';
import { useI18n } from '../../../core/i18n/index.tsx';
import type { JiraFilter } from '../../../core/api/jira.ts';
import type { QueueConfig } from '../../../core/storage/schema.ts';
import { AdsButton, AdsIconButton, AdsLozenge, AdsSectionMessage } from '../ads/index.ts';

export interface StarredFiltersSubPanelProps {
  siteId?: string;
  queues: readonly QueueConfig[];
  loading: boolean;
  filters: JiraFilter[] | null;
  error: string | null;
  addingFilterId: string | null;
  onAddFilter: (filter: JiraFilter) => void;
  onClose: () => void;
}

export function StarredFiltersSubPanel({
  siteId,
  queues,
  loading,
  filters,
  error,
  addingFilterId,
  onAddFilter,
  onClose,
}: StarredFiltersSubPanelProps) {
  const { t } = useI18n();

  return (
    <div
      className="qbrief-popover-inline px-[var(--rail-inset)] py-2.5 border-b flex flex-col gap-2"
      style={{
        backgroundColor: 'var(--ds-surface)',
        borderColor: 'var(--ds-border)',
      }}
    >
      <div className="flex items-center justify-between gap-1">
        <span className="text-[11.5px] font-semibold inline-flex items-center gap-1">
          <Star className="w-3.5 h-3.5" style={{ color: 'var(--ds-icon-warning)' }} />
          {t('queueManager.starredFiltersTitle')}
        </span>
        <AdsIconButton
          appearance="subtle"
          spacing="compact"
          onClick={onClose}
          label={t('queueManager.closeStarredFilters')}
          icon={<X className="w-3.5 h-3.5" aria-hidden="true" />}
        />
      </div>

      {loading ? (
        <div
          className="py-3 flex items-center justify-center gap-1.5 text-[11.5px]"
          style={{ color: 'var(--ds-text-subtle)' }}
        >
          <Loader2 className="w-3.5 h-3.5 animate-spin" />
          <span>{t('queueManager.loadingFilters')}</span>
        </div>
      ) : error ? (
        <AdsSectionMessage appearance="error">
          <p className="m-0 text-[11px]">{error}</p>
        </AdsSectionMessage>
      ) : !filters || filters.length === 0 ? (
        <p className="m-0 text-[11px]" style={{ color: 'var(--ds-text-subtle)' }}>
          {t('queueManager.noStarredFilters')}
        </p>
      ) : (
        <div className="flex flex-col gap-1.5 max-h-[200px] overflow-y-auto">
          {filters.map((filter) => {
            const queueId = siteId ? `${siteId}-filter-${filter.id}` : '';
            const alreadyAdded = queues.some((q) => q.id === queueId);
            const isAdding = addingFilterId === filter.id;
            return (
              <div
                key={filter.id}
                className="p-2 rounded-[6px] border flex items-center justify-between gap-1.5 min-w-0"
                style={{
                  backgroundColor: 'var(--ds-surface-sunken)',
                  borderColor: 'var(--ds-border)',
                }}
              >
                <div className="min-w-0 flex-1">
                  <div
                    className="text-[11.5px] font-medium truncate"
                    title={filter.name}
                    style={{ color: 'var(--ds-text)' }}
                  >
                    {filter.name}
                  </div>
                  <div
                    className="text-[10px] font-mono truncate"
                    title={filter.jql}
                    style={{ color: 'var(--ds-text-subtlest)' }}
                  >
                    {filter.jql}
                  </div>
                </div>
                {alreadyAdded ? (
                  <AdsLozenge appearance="success" size="compact">
                    {t('common.added')}
                  </AdsLozenge>
                ) : (
                  <AdsButton
                    appearance="default"
                    spacing="compact"
                    isLoading={isAdding}
                    isDisabled={isAdding}
                    onClick={() => onAddFilter(filter)}
                  >
                    {t('common.add')}
                  </AdsButton>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
