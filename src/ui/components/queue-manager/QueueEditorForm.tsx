import type { Dispatch, SetStateAction } from 'react';
import { Sparkles, X } from 'lucide-react';
import { useI18n } from '../../../core/i18n/index.tsx';
import { JQL_PRESETS, type JqlValidationResult } from '../../../core/api/jql.ts';
import type { QueueConfig } from '../../../core/storage/schema.ts';
import { AdsButton, AdsIconButton, AdsTextField } from '../ads/index.ts';

export interface QueueDraft {
  id: string | null;
  kind: QueueConfig['kind'];
  name: string;
  jql: string;
  enabled: boolean;
  includeInBadge: boolean;
  notify: boolean;
}

export const EMPTY_DRAFT: QueueDraft = {
  id: null,
  kind: 'jql',
  name: '',
  jql: '',
  enabled: true,
  includeInBadge: true,
  notify: true,
};

export function appendUpdatedBound(jql: string): string {
  const trimmed = jql.trim();
  const clause = 'updated >= -30d';
  if (!trimmed) {
    return `${clause} ORDER BY updated DESC`;
  }

  const orderByMatch = /\border\s+by\b/i.exec(trimmed);
  if (orderByMatch) {
    const before = trimmed.slice(0, orderByMatch.index).trim();
    const orderBy = trimmed.slice(orderByMatch.index).trim();
    if (!before) {
      return `${clause} ${orderBy}`;
    }
    return `(${before}) AND ${clause} ${orderBy}`;
  }

  return `(${trimmed}) AND ${clause}`;
}

export interface QueueEditorFormProps {
  draft: QueueDraft;
  setDraft: Dispatch<SetStateAction<QueueDraft>>;
  validation: JqlValidationResult;
  saving: boolean;
  onSave: () => void;
  onClose: () => void;
}

export function QueueEditorForm({
  draft,
  setDraft,
  validation,
  saving,
  onSave,
  onClose,
}: QueueEditorFormProps) {
  const { t } = useI18n();

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!saving && draft.name.trim() && (draft.kind !== 'jql' || validation.valid)) {
          onSave();
        }
      }}
      className="qbrief-popover-inline px-[var(--rail-inset)] py-2.5 border-b flex flex-col gap-2"
      style={{
        backgroundColor: 'var(--ds-surface)',
        borderColor: 'var(--ds-border)',
      }}
    >
      <div className="flex items-center justify-between gap-1">
        <span className="text-[11.5px] font-semibold" style={{ color: 'var(--ds-text)' }}>
          {draft.id ? t('queueManager.editQueue') : t('queueManager.newJqlQueue')}
        </span>
        <AdsIconButton
          appearance="subtle"
          spacing="compact"
          onClick={onClose}
          label={t('queueManager.closeEditor')}
          icon={<X className="w-3.5 h-3.5" aria-hidden="true" />}
        />
      </div>

      <div className="flex flex-col gap-1">
        <label
          htmlFor="rail-queue-name"
          className="text-[11px] font-medium"
          style={{ color: 'var(--ds-text-subtle)' }}
        >
          {t('queueManager.queueName')}
        </label>
        <AdsTextField
          id="rail-queue-name"
          isCompact
          value={draft.name}
          onChange={(e) => {
            const name = e.currentTarget.value;
            setDraft((prev) => ({ ...prev, name }));
          }}
          placeholder="e.g. My open tickets"
          autoFocus
        />
      </div>

      {draft.kind === 'jql' && (
        <>
          {!draft.id && (
            <div className="flex flex-col gap-1">
              <span
                className="text-[10.5px] font-medium inline-flex items-center gap-1"
                style={{ color: 'var(--ds-text-subtlest)' }}
              >
                <Sparkles className="w-3 h-3" aria-hidden="true" />
                Presets
              </span>
              <div className="flex flex-wrap gap-1">
                {JQL_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() =>
                      setDraft((prev) => ({
                        ...prev,
                        name: prev.name.trim() ? prev.name : preset.name,
                        jql: preset.jql,
                      }))
                    }
                    className="px-1.5 py-0.5 rounded-[4px] border border-[var(--ds-border)] bg-[var(--ds-surface-sunken)] text-[10.5px] font-medium cursor-pointer transition-colors hover:bg-[var(--ds-surface-hovered)] focus-visible:outline-2 focus-visible:outline-[var(--ds-border-focused,#388bff)] focus-visible:outline-offset-1"
                    style={{
                      color: 'var(--ds-text-subtle)',
                    }}
                    title={preset.jql}
                  >
                    {preset.name}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="flex flex-col gap-1">
            <label
              htmlFor="rail-queue-jql"
              className="text-[11px] font-medium"
              style={{ color: 'var(--ds-text-subtle)' }}
            >
              JQL query
            </label>
            <textarea
              id="rail-queue-jql"
              rows={3}
              value={draft.jql}
              onChange={(e) => {
                const jql = e.currentTarget.value;
                setDraft((prev) => ({ ...prev, jql }));
              }}
              placeholder="assignee = currentUser() AND resolution = Unresolved ORDER BY updated DESC"
              className={`ads-input w-full px-2 py-1.5 text-[11px] font-mono leading-[15px] resize-y ${
                draft.jql.trim() && !validation.valid ? 'ads-input-invalid' : ''
              }`}
            />
            {draft.jql.trim() && !validation.valid && validation.error && (
              <div className="flex flex-col gap-1">
                <p
                  className="m-0 text-[10.5px] leading-[14px]"
                  style={{ color: 'var(--ds-text-danger)' }}
                >
                  {validation.error}
                </p>
                <button
                  type="button"
                  onClick={() =>
                    setDraft((prev) => ({ ...prev, jql: appendUpdatedBound(prev.jql) }))
                  }
                  className="self-start text-[10.5px] font-medium underline bg-transparent border-0 p-0 rounded-[3px] cursor-pointer focus-visible:outline-2 focus-visible:outline-[var(--ds-border-focused,#388bff)] focus-visible:outline-offset-1"
                  style={{ color: 'var(--ds-link)' }}
                >
                  + Add updated &gt;= -30d bound
                </button>
              </div>
            )}
            {draft.jql.trim() && validation.valid && validation.warning && (
              <p
                className="m-0 text-[10.5px] leading-[14px]"
                style={{ color: 'var(--ds-text-warning)' }}
              >
                {validation.warning}
              </p>
            )}
          </div>
        </>
      )}

      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-0.5 text-[11px]">
        <label className="inline-flex items-center gap-1 cursor-pointer">
          <input
            type="checkbox"
            checked={draft.enabled}
            onChange={(e) => {
              const enabled = e.currentTarget.checked;
              setDraft((p) => ({ ...p, enabled }));
            }}
            className="accent-[var(--ds-background-brand-bold,#0c66e4)]"
          />
          <span>Enabled</span>
        </label>
        <label className="inline-flex items-center gap-1 cursor-pointer">
          <input
            type="checkbox"
            checked={draft.includeInBadge}
            onChange={(e) => {
              const includeInBadge = e.currentTarget.checked;
              setDraft((p) => ({ ...p, includeInBadge }));
            }}
            className="accent-[var(--ds-background-brand-bold,#0c66e4)]"
          />
          <span>Badge</span>
        </label>
        <label className="inline-flex items-center gap-1 cursor-pointer">
          <input
            type="checkbox"
            checked={draft.notify}
            onChange={(e) => {
              const notify = e.currentTarget.checked;
              setDraft((p) => ({ ...p, notify }));
            }}
            className="accent-[var(--ds-background-brand-bold,#0c66e4)]"
          />
          <span>Notify</span>
        </label>
      </div>

      <div className="flex items-center justify-end gap-1.5 pt-1">
        <AdsButton appearance="subtle" spacing="compact" onClick={onClose}>
          {t('common.cancel')}
        </AdsButton>
        <AdsButton
          type="submit"
          appearance="primary"
          spacing="compact"
          isLoading={saving}
          isDisabled={
            saving || !draft.name.trim() || (draft.kind === 'jql' && !validation.valid)
          }
        >
          {draft.id ? t('common.save') : t('queueManager.addQueue')}
        </AdsButton>
      </div>
    </form>
  );
}
