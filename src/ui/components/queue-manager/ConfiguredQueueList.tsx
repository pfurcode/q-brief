import { useState } from 'react';
import {
  Bell,
  BellOff,
  Check,
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  Hash,
  ListFilter,
  Pencil,
  Trash2,
} from 'lucide-react';
import { useI18n } from '../../../core/i18n/index.tsx';
import type { QueueConfig, QueueSnapshot } from '../../../core/storage/schema.ts';
import { AdsButton, AdsIconButton, AdsLozenge } from '../ads/index.ts';

export interface ConfiguredQueueListProps {
  queues: readonly QueueConfig[];
  snapshots: Record<string, QueueSnapshot>;
  activeQueueId: string | null;
  editingQueueId: string | null;
  onSelectQueue: (queueId: string) => void;
  onToggleField: (queueId: string, field: 'enabled' | 'includeInBadge' | 'notify') => void;
  onMoveQueue: (queueId: string, direction: -1 | 1) => void;
  onEditQueue: (queue: QueueConfig) => void;
  onDeleteQueue: (queueId: string) => void;
}

export function ConfiguredQueueList({
  queues,
  snapshots,
  activeQueueId,
  editingQueueId,
  onSelectQueue,
  onToggleField,
  onMoveQueue,
  onEditQueue,
  onDeleteQueue,
}: ConfiguredQueueListProps) {
  const { t } = useI18n();
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  if (queues.length === 0) {
    return (
      <div className="p-5 flex flex-col items-center justify-center text-center gap-2">
        <ListFilter
          className="w-6 h-6"
          strokeWidth={1.6}
          style={{ color: 'var(--ds-icon-subtle)' }}
          aria-hidden="true"
        />
        <p className="m-0 text-[12px] font-medium" style={{ color: 'var(--ds-text)' }}>
          {t('queueManager.noQueuesTitle')}
        </p>
        <p className="m-0 text-[11px]" style={{ color: 'var(--ds-text-subtle)' }}>
          {t('queueManager.noQueuesHint')}
        </p>
      </div>
    );
  }

  return (
    <div className="flex flex-col divide-y divide-[var(--ds-border,#091e4224)]">
      {queues.map((queue, idx) => {
        const isSelected = queue.id === activeQueueId;
        const count = snapshots[queue.id]?.totalCount;
        const isEditingThis = editingQueueId === queue.id;
        return (
          <div
            key={queue.id}
            className="px-[var(--rail-inset)] py-2 flex flex-col gap-1.5 transition-colors"
            style={{
              backgroundColor: isEditingThis
                ? 'var(--ds-background-selected)'
                : !queue.enabled
                  ? 'color-mix(in srgb, var(--ds-surface-sunken) 65%, transparent)'
                  : 'transparent',
              opacity: queue.enabled ? 1 : 0.72,
            }}
          >
            {/* Top row: Clickable Queue Name + Kind + Count */}
            <div className="flex items-center justify-between gap-1.5 min-w-0">
              <button
                type="button"
                disabled={!queue.enabled}
                onClick={() => onSelectQueue(queue.id)}
                title={
                  queue.enabled
                    ? t('queueManager.openNamed', { name: queue.name })
                    : t('queueManager.disabledSuffix', { name: queue.name })
                }
                className="min-w-0 flex-1 text-left bg-transparent border-0 p-0 rounded-[3px] flex items-center gap-1.5 cursor-pointer disabled:cursor-default group focus-visible:outline-2 focus-visible:outline-[var(--ds-border-focused,#388bff)] focus-visible:outline-offset-1"
              >
                <span
                  className="text-[12px] font-semibold truncate group-hover:underline"
                  style={{
                    color: isSelected ? 'var(--ds-text-selected)' : 'var(--ds-text)',
                  }}
                >
                  {queue.name}
                </span>
                {isSelected && (
                  <Check
                    className="w-3 h-3 shrink-0"
                    strokeWidth={2.4}
                    style={{ color: 'var(--ds-icon-brand)' }}
                    aria-hidden="true"
                  />
                )}
              </button>

              <div className="flex items-center gap-1 shrink-0">
                <AdsLozenge
                  appearance={queue.kind === 'jsm_queue' ? 'inprogress' : 'default'}
                  size="compact"
                >
                  {queue.kind === 'jsm_queue' ? 'JSM' : 'JQL'}
                </AdsLozenge>
                {typeof count === 'number' && (
                  <span
                    className="text-[10.5px] font-medium tabular-nums"
                    style={{ color: 'var(--ds-text-subtlest)' }}
                  >
                    {count}
                  </span>
                )}
              </div>
            </div>

            {/* JQL Preview */}
            {queue.jql && (
              <div
                className="text-[10.5px] font-mono truncate"
                title={queue.jql}
                style={{ color: 'var(--ds-text-subtlest)' }}
              >
                {queue.jql}
              </div>
            )}

            {/* Controls row: toggles on left, reorder / edit / delete on right */}
            <div className="flex items-center justify-between gap-1 pt-0.5">
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => onToggleField(queue.id, 'enabled')}
                  title={queue.enabled ? 'Disable queue' : 'Enable queue'}
                  aria-label={queue.enabled ? `Disable ${queue.name}` : `Enable ${queue.name}`}
                  aria-pressed={queue.enabled}
                  className="h-5 px-1.5 rounded-[4px] border text-[10px] font-medium inline-flex items-center gap-1 cursor-pointer transition-colors focus-visible:outline-2 focus-visible:outline-[var(--ds-border-focused,#388bff)] focus-visible:outline-offset-1"
                  style={{
                    backgroundColor: queue.enabled
                      ? 'var(--ds-background-selected)'
                      : 'var(--ds-surface)',
                    borderColor: queue.enabled
                      ? 'color-mix(in srgb, var(--ds-border-selected) 35%, transparent)'
                      : 'var(--ds-border)',
                    color: queue.enabled ? 'var(--ds-text-selected)' : 'var(--ds-text-subtlest)',
                  }}
                >
                  {queue.enabled ? (
                    <Eye className="w-3 h-3 shrink-0" aria-hidden="true" />
                  ) : (
                    <EyeOff className="w-3 h-3 shrink-0" aria-hidden="true" />
                  )}
                  <span>{queue.enabled ? 'On' : 'Off'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => onToggleField(queue.id, 'includeInBadge')}
                  title={
                    queue.includeInBadge
                      ? 'Included in toolbar badge count (click to exclude)'
                      : 'Excluded from toolbar badge count (click to include)'
                  }
                  aria-label={`Toggle badge count for ${queue.name}`}
                  aria-pressed={queue.includeInBadge}
                  className="h-5 w-5 rounded-[4px] border inline-flex items-center justify-center cursor-pointer transition-colors focus-visible:outline-2 focus-visible:outline-[var(--ds-border-focused,#388bff)] focus-visible:outline-offset-1"
                  style={{
                    backgroundColor: queue.includeInBadge
                      ? 'var(--ds-background-selected)'
                      : 'var(--ds-surface)',
                    borderColor: queue.includeInBadge
                      ? 'color-mix(in srgb, var(--ds-border-selected) 35%, transparent)'
                      : 'var(--ds-border)',
                    color: queue.includeInBadge
                      ? 'var(--ds-text-selected)'
                      : 'var(--ds-text-subtlest)',
                  }}
                >
                  <Hash className="w-3 h-3 shrink-0" aria-hidden="true" />
                </button>

                <button
                  type="button"
                  onClick={() => onToggleField(queue.id, 'notify')}
                  title={
                    queue.notify
                      ? 'Desktop notifications on (click to mute)'
                      : 'Desktop notifications muted (click to enable)'
                  }
                  aria-label={`Toggle notifications for ${queue.name}`}
                  aria-pressed={queue.notify}
                  className="h-5 w-5 rounded-[4px] border inline-flex items-center justify-center cursor-pointer transition-colors focus-visible:outline-2 focus-visible:outline-[var(--ds-border-focused,#388bff)] focus-visible:outline-offset-1"
                  style={{
                    backgroundColor: queue.notify
                      ? 'var(--ds-background-selected)'
                      : 'var(--ds-surface)',
                    borderColor: queue.notify
                      ? 'color-mix(in srgb, var(--ds-border-selected) 35%, transparent)'
                      : 'var(--ds-border)',
                    color: queue.notify ? 'var(--ds-text-selected)' : 'var(--ds-text-subtlest)',
                  }}
                >
                  {queue.notify ? (
                    <Bell className="w-3 h-3 shrink-0" aria-hidden="true" />
                  ) : (
                    <BellOff className="w-3 h-3 shrink-0" aria-hidden="true" />
                  )}
                </button>
              </div>

              <div className="flex items-center gap-0.5 shrink-0">
                <AdsIconButton
                  appearance="subtle"
                  spacing="compact"
                  isDisabled={idx === 0}
                  onClick={() => onMoveQueue(queue.id, -1)}
                  label={`Move ${queue.name} up`}
                  icon={<ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />}
                />
                <AdsIconButton
                  appearance="subtle"
                  spacing="compact"
                  isDisabled={idx === queues.length - 1}
                  onClick={() => onMoveQueue(queue.id, 1)}
                  label={`Move ${queue.name} down`}
                  icon={<ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />}
                />
                <AdsIconButton
                  appearance="subtle"
                  spacing="compact"
                  onClick={() => onEditQueue(queue)}
                  label={`Edit ${queue.name}`}
                  icon={<Pencil className="w-3 h-3" aria-hidden="true" />}
                />
                <AdsIconButton
                  appearance="subtle"
                  spacing="compact"
                  onClick={() =>
                    setConfirmDeleteId((cur) => (cur === queue.id ? null : queue.id))
                  }
                  label={`Delete ${queue.name}`}
                  icon={
                    <Trash2
                      className="w-3 h-3"
                      style={{ color: 'var(--ds-icon-danger)' }}
                      aria-hidden="true"
                    />
                  }
                />
              </div>
            </div>
            {confirmDeleteId === queue.id && (
              <div
                className="flex items-center justify-between gap-2 px-2 py-1.5 rounded-[4px] border text-[11px]"
                style={{
                  backgroundColor: 'var(--ds-background-danger)',
                  borderColor: 'var(--ds-border-danger)',
                  color: 'var(--ds-text-danger)',
                }}
              >
                <span className="font-medium truncate">Delete &ldquo;{queue.name}&rdquo;?</span>
                <div className="flex items-center gap-1 shrink-0">
                  <AdsButton
                    appearance="subtle"
                    spacing="compact"
                    onClick={() => setConfirmDeleteId(null)}
                  >
                    {t('common.cancel')}
                  </AdsButton>
                  <AdsButton
                    appearance="danger"
                    spacing="compact"
                    onClick={() => {
                      setConfirmDeleteId(null);
                      onDeleteQueue(queue.id);
                    }}
                  >
                    {t('common.delete')}
                  </AdsButton>
                </div>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
