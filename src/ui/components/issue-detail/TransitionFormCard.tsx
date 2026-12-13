import type { Dispatch, SetStateAction } from 'react';
import { X } from 'lucide-react';
import { useI18n } from '../../../core/i18n/index.tsx';
import type { IssueTransition } from '../../../core/api/jira.ts';
import type { IssueSummary } from '../../../core/storage/schema.ts';
import { AdsButton, AdsIconButton, AdsLozenge, AdsTextField, type AdsLozengeAppearance } from '../ads/index.ts';

function getTransitionLozengeAppearance(
  categoryKey?: IssueSummary['status']['categoryKey'],
): AdsLozengeAppearance {
  switch (categoryKey) {
    case 'indeterminate':
      return 'inprogress';
    case 'done':
      return 'success';
    case 'new':
    case 'undefined':
    default:
      return 'default';
  }
}

export interface TransitionFormCardProps {
  pendingTransition: IssueTransition;
  transitionValues: Record<string, string | string[]>;
  setTransitionValues: Dispatch<SetStateAction<Record<string, string | string[]>>>;
  submitting: boolean;
  canSubmit: boolean;
  onSubmit: () => void;
  onCancel: () => void;
}

export function TransitionFormCard({
  pendingTransition,
  transitionValues,
  setTransitionValues,
  submitting,
  canSubmit,
  onSubmit,
  onCancel,
}: TransitionFormCardProps) {
  const { t } = useI18n();

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit();
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && !submitting) {
          e.stopPropagation();
          onCancel();
        }
      }}
      className="qbrief-popover-inline rounded-[4px] border p-3 flex flex-col gap-2.5"
      style={{
        backgroundColor: 'var(--ds-surface-sunken)',
        borderColor: 'var(--ds-border-focused)',
      }}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="text-[12px] font-semibold" style={{ color: 'var(--ds-text)' }}>
            {t('detail.transitionTo')}
          </span>
          <AdsLozenge
            appearance={getTransitionLozengeAppearance(pendingTransition.to.categoryKey)}
            isBold={false}
          >
            {pendingTransition.to.name}
          </AdsLozenge>
        </div>
        <AdsIconButton
          appearance="subtle"
          spacing="compact"
          onClick={onCancel}
          label={t('detail.cancelTransition')}
          icon={
            <X
              className="w-3.5 h-3.5"
              style={{ color: 'var(--ds-icon-subtle)' }}
              aria-hidden="true"
            />
          }
        />
      </div>

      <div className="flex flex-col gap-2">
        {(pendingTransition.requiredFields ?? []).map((field) => {
          const fieldId = `transition-field-${field.key}`;
          const rawVal = transitionValues[field.key];
          const stringValue = typeof rawVal === 'string' ? rawVal : '';
          const arrayValue = Array.isArray(rawVal) ? rawVal : [];

          if (field.kind === 'multiselect' && field.allowedValues) {
            return (
              <fieldset key={field.key} className="m-0 p-0 border-0 flex flex-col gap-1">
                <legend
                  className="p-0 text-[11px] font-semibold"
                  style={{ color: 'var(--ds-text-subtle)' }}
                >
                  {field.name}
                  <span aria-hidden="true" style={{ color: 'var(--ds-text-danger)' }}>
                    {' '}
                    *
                  </span>
                </legend>
                <div
                  className="rounded-[3px] border p-1.5 max-h-[140px] overflow-y-auto flex flex-col gap-1"
                  style={{
                    backgroundColor: 'var(--ds-surface)',
                    borderColor: 'var(--ds-border-input, var(--ds-border))',
                  }}
                >
                  {field.allowedValues.map((opt) => {
                    const checked = arrayValue.includes(opt.id);
                    const optId = `${fieldId}-${opt.id}`;
                    return (
                      <label
                        key={opt.id}
                        htmlFor={optId}
                        className="flex items-center gap-2 px-1 py-0.5 rounded-[3px] text-[12px] cursor-pointer select-none hover:bg-[var(--ds-background-neutral-subtle-hovered,rgba(9,30,66,0.06))]"
                        style={{ color: 'var(--ds-text)' }}
                      >
                        <input
                          id={optId}
                          type="checkbox"
                          checked={checked}
                          disabled={submitting}
                          onChange={() => {
                            setTransitionValues((prev) => {
                              const cur = Array.isArray(prev[field.key])
                                ? (prev[field.key] as string[])
                                : [];
                              const next = cur.includes(opt.id)
                                ? cur.filter((id) => id !== opt.id)
                                : [...cur, opt.id];
                              return { ...prev, [field.key]: next };
                            });
                          }}
                          className="w-3.5 h-3.5 shrink-0 cursor-pointer accent-[var(--ds-background-brand-bold,#0c66e4)]"
                        />
                        <span className="truncate">{opt.label}</span>
                      </label>
                    );
                  })}
                </div>
              </fieldset>
            );
          }

          return (
            <div key={field.key} className="flex flex-col gap-1">
              <label
                htmlFor={fieldId}
                className="text-[11px] font-semibold"
                style={{ color: 'var(--ds-text-subtle)' }}
              >
                {field.name}
                <span aria-hidden="true" style={{ color: 'var(--ds-text-danger)' }}>
                  {' '}
                  *
                </span>
              </label>
              {field.kind === 'select' && field.allowedValues ? (
                <select
                  id={fieldId}
                  value={stringValue}
                  required
                  aria-required="true"
                  disabled={submitting}
                  onChange={(e) => {
                    const val = e.currentTarget.value;
                    setTransitionValues((prev) => ({
                      ...prev,
                      [field.key]: val,
                    }));
                  }}
                  className="ads-input h-[28px] w-full px-2 text-[12px]"
                >
                  {field.allowedValues.length > 1 && (
                    <option value="" disabled>
                      Select {field.name.toLowerCase()}…
                    </option>
                  )}
                  {field.allowedValues.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              ) : field.kind === 'textarea' ? (
                <textarea
                  id={fieldId}
                  rows={2}
                  required
                  aria-required="true"
                  disabled={submitting}
                  value={stringValue}
                  onChange={(e) => {
                    const val = e.currentTarget.value;
                    setTransitionValues((prev) => ({
                      ...prev,
                      [field.key]: val,
                    }));
                  }}
                  placeholder={`Enter ${field.name.toLowerCase()}…`}
                  className="ads-input w-full px-2 py-1.5 text-[12px] leading-snug resize-y"
                />
              ) : (
                <AdsTextField
                  id={fieldId}
                  type={
                    field.kind === 'number'
                      ? 'number'
                      : field.kind === 'date'
                        ? 'date'
                        : 'text'
                  }
                  isCompact
                  required
                  aria-required="true"
                  disabled={submitting}
                  value={stringValue}
                  onChange={(e) => {
                    const val = e.currentTarget.value;
                    setTransitionValues((prev) => ({
                      ...prev,
                      [field.key]: val,
                    }));
                  }}
                  placeholder={`Enter ${field.name.toLowerCase()}…`}
                />
              )}
            </div>
          );
        })}
      </div>

      <div className="flex items-center justify-end gap-1.5 pt-0.5">
        <AdsButton
          appearance="subtle"
          spacing="compact"
          isDisabled={submitting}
          onClick={onCancel}
        >
          {t('common.cancel')}
        </AdsButton>
        <AdsButton
          type="submit"
          appearance="primary"
          spacing="compact"
          isDisabled={!canSubmit}
          isLoading={submitting}
        >
          Transition
        </AdsButton>
      </div>
    </form>
  );
}
