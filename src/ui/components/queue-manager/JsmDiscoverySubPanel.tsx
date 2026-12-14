import { useMemo, useState } from 'react';
import { Compass, Loader2, Search, X } from 'lucide-react';
import { useI18n } from '../../../core/i18n/index.tsx';
import type { JsmDiscoveryResult, JsmQueueInfo } from '../../../core/api/jsm.ts';
import type { QueueConfig } from '../../../core/storage/schema.ts';
import { AdsButton, AdsIconButton, AdsLozenge, AdsSectionMessage } from '../ads/index.ts';

function isJsmQueueConfigured(
  queues: readonly QueueConfig[],
  serviceDeskId: string,
  jsmQueueId: string,
): boolean {
  return queues.some(
    (q) =>
      q.kind === 'jsm_queue' &&
      q.serviceDeskId === serviceDeskId &&
      q.jsmQueueId === jsmQueueId,
  );
}

export interface JsmDiscoverySubPanelProps {
  queues: readonly QueueConfig[];
  discovering: boolean;
  result: JsmDiscoveryResult | null;
  error: string | null;
  addingJsmKey: string | null;
  onAddQueue: (queue: JsmQueueInfo) => void;
  onClose: () => void;
}

export function JsmDiscoverySubPanel({
  queues,
  discovering,
  result,
  error,
  addingJsmKey,
  onAddQueue,
  onClose,
}: JsmDiscoverySubPanelProps) {
  const { t } = useI18n();
  const [searchQuery, setSearchQuery] = useState('');

  const filteredDesks = useMemo(() => {
    const desks = result?.serviceDesks ?? [];
    const q = searchQuery.trim().toLowerCase();
    if (!q) {
      return desks;
    }
    return desks
      .map((desk) => {
        const deskMatches =
          desk.projectName.toLowerCase().includes(q) || desk.projectKey.toLowerCase().includes(q);
        if (deskMatches) {
          return desk;
        }
        const matchingQueues = desk.queues.filter(
          (queue) =>
            queue.name.toLowerCase().includes(q) || queue.jql.toLowerCase().includes(q),
        );
        return { ...desk, queues: matchingQueues };
      })
      .filter((desk) => desk.queues.length > 0);
  }, [result?.serviceDesks, searchQuery]);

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
          <Compass className="w-3.5 h-3.5" style={{ color: 'var(--ds-icon-brand)' }} />
          {t('queueManager.jsmQueuesTitle')}
        </span>
        <AdsIconButton
          appearance="subtle"
          spacing="compact"
          onClick={onClose}
          label={t('queueManager.closeJsmDiscovery')}
          icon={<X className="w-3.5 h-3.5" aria-hidden="true" />}
        />
      </div>

      {discovering ? (
        <div
          className="py-3 flex items-center justify-center gap-1.5 text-[11.5px]"
          style={{ color: 'var(--ds-text-subtle)' }}
        >
          <Loader2 className="w-3.5 h-3.5 animate-spin" />
          <span>{t('queueManager.discoveringDesks')}</span>
        </div>
      ) : error ? (
        <AdsSectionMessage appearance="error">
          <p className="m-0 text-[11px]">{error}</p>
        </AdsSectionMessage>
      ) : !result || !result.available || result.serviceDesks.length === 0 ? (
        <p className="m-0 text-[11px]" style={{ color: 'var(--ds-text-subtle)' }}>
          {t('queueManager.noJsmDesks')}
        </p>
      ) : (
        <>
          <div className="relative flex items-center">
            <Search
              className="w-3 h-3 absolute left-2 pointer-events-none"
              style={{ color: 'var(--ds-icon-subtle)' }}
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t('queueManager.searchJsmPlaceholder')}
              aria-label={t('queueManager.searchJsmPlaceholder')}
              className="w-full h-7 pl-6 pr-6 rounded-[4px] border text-[11.5px] bg-[var(--ds-background-input)] text-[var(--ds-text)] border-[var(--ds-border-input)] focus:outline-none focus:border-[var(--ds-border-focused,#388bff)]"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label={t('popup.clearFilter')}
                className="absolute right-1.5 border-0 bg-transparent p-0.5 cursor-pointer inline-flex items-center justify-center"
                style={{ color: 'var(--ds-icon-subtle)' }}
              >
                <X className="w-3 h-3" aria-hidden="true" />
              </button>
            )}
          </div>

          {filteredDesks.length === 0 ? (
            <p className="m-0 py-2 text-center text-[11px]" style={{ color: 'var(--ds-text-subtle)' }}>
              {t('queueManager.noMatchingJsmQueues')}
            </p>
          ) : (
            <div className="flex flex-col gap-2 max-h-[220px] overflow-y-auto">
              {filteredDesks.map((desk) => (
                <div key={desk.id} className="flex flex-col gap-1">
                  <div
                    className="text-[10.5px] font-semibold uppercase tracking-wide truncate"
                    style={{ color: 'var(--ds-text-subtlest)' }}
                    title={desk.projectName}
                  >
                    {desk.projectName} ({desk.projectKey})
                  </div>
                  {desk.queues.length === 0 ? (
                    <span className="text-[10.5px]" style={{ color: 'var(--ds-text-subtlest)' }}>
                      {t('queueManager.noDeskQueues')}
                    </span>
                  ) : (
                    desk.queues.map((q) => {
                      const key = `${q.serviceDeskId}:${q.id}`;
                      const alreadyAdded = isJsmQueueConfigured(queues, q.serviceDeskId, q.id);
                      const isAdding = addingJsmKey === key;
                      return (
                        <div
                          key={key}
                          className="p-1.5 rounded-[6px] border flex items-center justify-between gap-1.5 min-w-0"
                          style={{
                            backgroundColor: 'var(--ds-surface-sunken)',
                            borderColor: 'var(--ds-border)',
                          }}
                        >
                          <div className="min-w-0 flex-1">
                            <div
                              className="text-[11.5px] font-medium truncate"
                              title={q.name}
                              style={{ color: 'var(--ds-text)' }}
                            >
                              {q.name}
                            </div>
                            {typeof q.issueCount === 'number' && (
                              <span
                                className="text-[10px] tabular-nums"
                                style={{ color: 'var(--ds-text-subtlest)' }}
                              >
                                {q.issueCount === 1
                                  ? t('queueManager.issueCountOne', { count: q.issueCount })
                                  : t('queueManager.issueCountMany', { count: q.issueCount })}
                              </span>
                            )}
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
                              onClick={() => onAddQueue(q)}
                            >
                              {t('common.add')}
                            </AdsButton>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
