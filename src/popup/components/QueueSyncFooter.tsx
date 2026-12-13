import { Settings } from 'lucide-react';
import { useI18n } from '../../core/i18n/index.tsx';
import type { SyncRuntimeState } from '../../core/storage/schema.ts';
import { AdsIconButton } from '../../ui/components/ads/index.ts';
import { Timestamp } from '../../ui/components/Timestamp.tsx';
import { formatFooterIssueCount } from '../../ui/utils/issueList.ts';

export interface QueueSyncFooterProps {
  onOpenSettings: () => void;
  refreshing: boolean;
  syncState: SyncRuntimeState;
  syncStatusDotColor: string;
  visibleCount: number;
  loadedCount: number;
  totalCount: number;
  isFiltered: boolean;
}

export function QueueSyncFooter({
  onOpenSettings,
  refreshing,
  syncState,
  syncStatusDotColor,
  visibleCount,
  loadedCount,
  totalCount,
  isFiltered,
}: QueueSyncFooterProps) {
  const { t } = useI18n();

  return (
    <footer
      className="h-[30px] flex items-center justify-between gap-2 px-[var(--rail-inset)] border-t text-[11px] shrink-0"
      style={{
        backgroundColor: 'var(--ds-surface-sunken)',
        borderColor: 'var(--ds-border)',
        color: 'var(--ds-text-subtlest)',
      }}
    >
      <div className="flex items-center gap-1 min-w-0">
        <AdsIconButton
          appearance="subtle"
          spacing="compact"
          className="!w-[22px] !h-[22px] -ml-1 shrink-0"
          onClick={onOpenSettings}
          label={t('common.openSettings')}
          icon={<Settings className="w-3.5 h-3.5 shrink-0" strokeWidth={1.85} aria-hidden="true" />}
        />
        <span className="inline-flex items-center gap-1.5 min-w-0 truncate">
          <span
            aria-hidden="true"
            className={`w-1.5 h-1.5 rounded-full shrink-0 ${
              refreshing || syncState.status === 'syncing' ? 'animate-pulse' : ''
            }`}
            style={{ backgroundColor: syncStatusDotColor }}
          />
          <span className="truncate">
            {refreshing || syncState.status === 'syncing' ? (
              t('common.syncing')
            ) : syncState.lastSyncAt ? (
              <Timestamp
                value={syncState.lastSyncAt}
                prefix={t('popup.syncedPrefix')}
                fallback={t('popup.notSyncedYet')}
              />
            ) : (
              t('popup.notSyncedYet')
            )}
          </span>
        </span>
      </div>
      <span className="shrink-0 tabular-nums font-medium">
        {formatFooterIssueCount(visibleCount, loadedCount, totalCount, isFiltered)}
      </span>
    </footer>
  );
}
