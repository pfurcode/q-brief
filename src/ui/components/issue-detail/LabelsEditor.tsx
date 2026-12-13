import { useState } from 'react';
import { Plus, X } from 'lucide-react';
import { useI18n } from '../../../core/i18n/index.tsx';
import { AdsTag } from '../ads/index.ts';

export interface LabelsEditorProps {
  labels: string[] | null;
  loading: boolean;
  canEdit: boolean;
  updatingField: boolean;
  hasRowsAbove: boolean;
  onUpdateLabels: (nextLabels: string[]) => void;
}

export function LabelsEditor({
  labels,
  loading,
  canEdit,
  updatingField,
  hasRowsAbove,
  onUpdateLabels,
}: LabelsEditorProps) {
  const { t } = useI18n();
  const [addingLabel, setAddingLabel] = useState(false);
  const [newLabelText, setNewLabelText] = useState('');

  return (
    <div
      className={`col-span-2 ${hasRowsAbove ? 'pt-1.5 border-t ' : ''}flex items-start gap-2 min-w-0`}
      style={{ borderColor: 'var(--ds-border)' }}
    >
      <dt
        className="text-[12px] font-medium leading-[16px] shrink-0 w-[64px] pt-0.5"
        style={{ color: 'var(--ds-text-subtle)' }}
      >
        {t('detail.labels')}
      </dt>
      <dd className="flex-1 flex items-center flex-wrap gap-1 min-w-0 m-0">
        {labels && labels.length > 0 ? (
          labels.map((label) => (
            <span key={label} className="inline-flex items-center gap-0.5">
              <AdsTag text={label} />
              {canEdit && (
                <button
                  type="button"
                  disabled={updatingField}
                  aria-label={t('detail.removeLabel', { label })}
                  onClick={() => onUpdateLabels(labels.filter((l) => l !== label))}
                  className="w-4 h-4 inline-flex items-center justify-center rounded-[2px] border-0 bg-transparent cursor-pointer hover:bg-[var(--ds-background-neutral-hovered)] focus-visible:outline-2 focus-visible:outline-[var(--ds-border-focused,#388bff)] focus-visible:outline-offset-1"
                  style={{ color: 'var(--ds-icon-subtle)' }}
                >
                  <X className="w-2.5 h-2.5" aria-hidden="true" />
                </button>
              )}
            </span>
          ))
        ) : !addingLabel ? (
          <span style={{ color: 'var(--ds-text-subtlest)' }}>
            {loading && !labels ? t('common.loading') : t('common.none')}
          </span>
        ) : null}

        {canEdit && labels && (
          addingLabel ? (
            <form
              className="inline-flex items-center gap-1"
              onSubmit={(e) => {
                e.preventDefault();
                const cleaned = newLabelText.trim().replace(/\s+/g, '-');
                if (cleaned && !labels.includes(cleaned)) {
                  onUpdateLabels([...labels, cleaned]);
                }
                setNewLabelText('');
                setAddingLabel(false);
              }}
            >
              <input
                type="text"
                value={newLabelText}
                onChange={(e) => setNewLabelText(e.currentTarget.value)}
                onBlur={() => {
                  if (!newLabelText.trim()) setAddingLabel(false);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    setNewLabelText('');
                    setAddingLabel(false);
                  }
                }}
                placeholder={t('detail.newLabelPlaceholder')}
                aria-label={t('detail.newLabelPlaceholder')}
                autoFocus
                className="ads-input h-[22px] w-[100px] px-1.5 text-[11px]"
              />
            </form>
          ) : (
            <button
              type="button"
              disabled={updatingField}
              aria-label={t('detail.addLabel')}
              onClick={() => setAddingLabel(true)}
              className="inline-flex items-center gap-0.5 px-1.5 h-[20px] rounded-[3px] text-[11px] border-0 bg-[var(--ds-background-neutral)] cursor-pointer hover:bg-[var(--ds-background-neutral-hovered)] focus-visible:outline-2 focus-visible:outline-[var(--ds-border-focused,#388bff)] focus-visible:outline-offset-1"
              style={{
                color: 'var(--ds-text-subtle)',
              }}
            >
              <Plus className="w-3 h-3" aria-hidden="true" />
              <span>Add</span>
            </button>
          )
        )}
      </dd>
    </div>
  );
}
