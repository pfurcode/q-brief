import { useMemo } from 'react';
import { CheckCheck, ChevronDown } from 'lucide-react';
import { useI18n } from '../../core/i18n/index.tsx';
import {
  filterIssuesByEnabledSpaces,
  type QueueConfig,
  type QueueSnapshot,
  type SpaceConfig,
} from '../../core/storage/schema.ts';
import { AdsIconButton } from '../../ui/components/ads/index.ts';
import { SiteLogo } from '../../ui/components/SiteLogo.tsx';
import type { SiteBranding } from '../../core/storage/siteBranding.ts';
import { ALL_QUEUES_ID } from '../../ui/utils/issueList.ts';

export const MANAGE_QUEUES_OPTION_VALUE = '__manage_queues__';

export interface QueueRailHeaderProps {
  siteBranding: SiteBranding | null;
  enabledQueues: readonly QueueConfig[];
  activeQueueId: string | null;
  allSpacesFilteredCount: number;
  snapshots: Record<string, QueueSnapshot>;
  spaces: readonly SpaceConfig[];
  activeQueueUnreadCount: number;
  onSelectQueue: (value: string) => void;
  onMarkAllRead: () => void;
}

export function QueueRailHeader({
  siteBranding,
  enabledQueues,
  activeQueueId,
  allSpacesFilteredCount,
  snapshots,
  spaces,
  activeQueueUnreadCount,
  onSelectQueue,
  onMarkAllRead,
}: QueueRailHeaderProps) {
  const { t } = useI18n();

  const queueCounts = useMemo(() => {
    const hasDisabledSpaces = spaces.length > 0 && spaces.some((s) => !s.enabled);
    const counts = new Map<string, number>();
    for (const queue of enabledQueues) {
      const snap = snapshots[queue.id];
      counts.set(
        queue.id,
        hasDisabledSpaces
          ? filterIssuesByEnabledSpaces(snap?.issues ?? [], spaces).length
          : (snap?.totalCount ?? 0),
      );
    }
    return counts;
  }, [enabledQueues, snapshots, spaces]);

  return (
    <header
      className="h-[46px] flex items-center justify-between gap-1 px-[var(--rail-inset)] border-b shrink-0"
      style={{
        backgroundColor: 'var(--ds-surface-sunken)',
        borderColor: 'var(--ds-border)',
      }}
    >
      <div className="flex items-center gap-1.5 min-w-0 flex-1">
        {siteBranding?.logoUrl && (
          <SiteLogo
            logoUrl={siteBranding.logoUrl}
            siteTitle={siteBranding.siteTitle}
            height={20}
            maxWidth={68}
          />
        )}
        {enabledQueues.length > 0 ? (
          <div className="relative flex items-center min-w-0 flex-1">
            <select
              aria-label={t('popup.selectQueue')}
              value={activeQueueId ?? ''}
              onChange={(e) => onSelectQueue(e.target.value)}
              className="ads-select w-full min-w-0 h-7 pl-2 pr-6 text-[12px] font-semibold truncate"
            >
              {enabledQueues.length > 1 && (
                <option value={ALL_QUEUES_ID}>
                  {t('popup.allQueues', { count: allSpacesFilteredCount })}
                </option>
              )}
              {enabledQueues.map((queue) => (
                <option key={queue.id} value={queue.id}>
                  {queue.name} ({queueCounts.get(queue.id) ?? 0})
                </option>
              ))}
              <option value={MANAGE_QUEUES_OPTION_VALUE}>
                ⚙ {t('popup.manageQueuesOption')}
              </option>
            </select>
            <ChevronDown
              className="w-3.5 h-3.5 absolute right-1.5 pointer-events-none"
              strokeWidth={2}
              style={{ color: 'var(--ds-icon-subtle)' }}
              aria-hidden="true"
            />
          </div>
        ) : (
          <span className="text-[13px] font-semibold leading-none truncate">Q Brief</span>
        )}
      </div>

      {/* Queue Utility Actions */}
      {activeQueueUnreadCount > 0 && (
        <div className="flex items-center gap-0 shrink-0">
          <AdsIconButton
            appearance="subtle"
            spacing="compact"
            onClick={onMarkAllRead}
            label={`${t('popup.markAllRead')} (${activeQueueUnreadCount})`}
            icon={
              <CheckCheck
                className="w-4 h-4 shrink-0"
                strokeWidth={1.85}
                style={{ color: 'var(--ds-icon-brand)' }}
                aria-hidden="true"
              />
            }
          />
        </div>
      )}
    </header>
  );
}
