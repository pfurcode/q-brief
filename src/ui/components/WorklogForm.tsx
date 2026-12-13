import { useEffect, useId, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { Clock } from 'lucide-react';
import {
  isValidJiraDuration,
  type IssueWorklogEntry,
  type WorklogAdjustEstimate,
} from '../../core/api/jira.ts';
import { useI18n } from '../../core/i18n/index.tsx';
import { sendRuntimeMessage } from '../../core/messaging/bus.ts';
import { AdsButton, AdsSectionMessage, AdsTextField } from './ads/index.ts';

const DURATION_PRESETS = ['15m', '30m', '1h', '2h', '4h'] as const;

export interface WorklogFormProps {
  issueKey: string;
  mode: 'add' | 'edit';
  worklogId?: string;
  initialTimeSpent?: string;
  initialStarted?: string;
  initialComment?: string;
  onSaved: (entry: IssueWorklogEntry) => void;
  onCancel: () => void;
}

function toDatetimeLocalValue(iso?: string): string {
  const date = iso ? new Date(iso) : new Date();
  const safe = Number.isNaN(date.getTime()) ? new Date() : date;
  const pad2 = (n: number) => String(n).padStart(2, '0');
  return (
    `${safe.getFullYear()}-${pad2(safe.getMonth() + 1)}-${pad2(safe.getDate())}` +
    `T${pad2(safe.getHours())}:${pad2(safe.getMinutes())}`
  );
}

export function WorklogForm({
  issueKey,
  mode,
  worklogId,
  initialTimeSpent = '',
  initialStarted,
  initialComment = '',
  onSaved,
  onCancel,
}: WorklogFormProps) {
  const { t } = useI18n();
  const baseId = useId();
  const timeSpentId = `${baseId}-time-spent`;
  const timeSpentHintId = `${baseId}-time-spent-hint`;
  const startedId = `${baseId}-started`;
  const descriptionId = `${baseId}-description`;
  const adjustId = `${baseId}-adjust`;
  const adjustValueId = `${baseId}-adjust-value`;

  const [timeSpent, setTimeSpent] = useState(initialTimeSpent);
  const [started, setStarted] = useState(() => toDatetimeLocalValue(initialStarted));
  const [commentText, setCommentText] = useState(initialComment);
  const [adjustEstimate, setAdjustEstimate] = useState<WorklogAdjustEstimate>('auto');
  const [adjustDuration, setAdjustDuration] = useState('');
  const [touched, setTouched] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const mountedRef = useRef(true);
  const activeIssueKeyRef = useRef(issueKey);
  activeIssueKeyRef.current = issueKey;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const trimmedTime = timeSpent.trim();
  const timeValid = isValidJiraDuration(trimmedTime);
  const showTimeError = (touched || trimmedTime.length > 0) && trimmedTime.length > 0 && !timeValid;

  const needsAdjustDuration = adjustEstimate === 'new' || adjustEstimate === 'manual';
  const trimmedAdjust = adjustDuration.trim();
  const adjustValid = !needsAdjustDuration || isValidJiraDuration(trimmedAdjust);
  const showAdjustError = needsAdjustDuration && trimmedAdjust.length > 0 && !adjustValid;

  const canSubmit = !submitting && timeValid && adjustValid;

  const submitWorklog = async () => {
    setTouched(true);
    if (!timeValid) {
      setError(t('worklog.invalidDuration'));
      return;
    }
    if (!adjustValid) {
      setError(t('worklog.invalidDuration'));
      return;
    }
    if (submitting) return;

    setSubmitting(true);
    setError(null);

    const payload = {
      timeSpent: trimmedTime,
      ...(started ? { started } : {}),
      ...(mode === 'edit' ? { commentText } : commentText.trim() ? { commentText: commentText.trim() } : {}),
      ...(adjustEstimate !== 'auto' ? { adjustEstimate } : {}),
      ...(adjustEstimate === 'new' ? { newEstimate: trimmedAdjust } : {}),
      ...(adjustEstimate === 'manual' ? { reduceBy: trimmedAdjust } : {}),
    };

    const targetKey = issueKey;
    const res =
      mode === 'edit' && worklogId
        ? await sendRuntimeMessage<IssueWorklogEntry>({
            type: 'UPDATE_WORKLOG',
            issueKey: targetKey,
            worklogId,
            ...payload,
          })
        : await sendRuntimeMessage<IssueWorklogEntry>({
            type: 'ADD_WORKLOG',
            issueKey: targetKey,
            ...payload,
          });

    if (!mountedRef.current || activeIssueKeyRef.current !== targetKey) {
      return;
    }
    setSubmitting(false);

    if (!res.ok) {
      setError(res.error.message);
      return;
    }

    onSaved(res.data);
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void submitWorklog();
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLFormElement>) => {
    if (e.key === 'Escape' && !submitting) {
      e.preventDefault();
      e.stopPropagation();
      onCancel();
      return;
    }
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter' && canSubmit) {
      e.preventDefault();
      void submitWorklog();
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      onKeyDown={handleKeyDown}
      aria-label={mode === 'edit' ? t('worklog.edit') : t('worklog.logWork')}
      className="rounded-[4px] border p-3 flex flex-col gap-2.5"
      style={{
        backgroundColor: 'var(--ds-surface-sunken)',
        borderColor: 'var(--ds-border)',
      }}
    >
      {/* Time spent + quick presets */}
      <div className="flex flex-col gap-1.5">
        <div className="flex items-center justify-between gap-2">
          <label
            htmlFor={timeSpentId}
            className="text-[11px] font-semibold flex items-center gap-1"
            style={{ color: 'var(--ds-text-subtle)' }}
          >
            <Clock className="w-3 h-3 shrink-0" aria-hidden="true" />
            <span>{t('worklog.timeSpent')}</span>
            <span aria-hidden="true" style={{ color: 'var(--ds-text-danger)' }}>
              *
            </span>
          </label>
          <div className="flex items-center gap-1 flex-wrap" role="group" aria-label="Quick durations">
            {DURATION_PRESETS.map((preset) => {
              const selected = trimmedTime.toLowerCase() === preset;
              return (
                <button
                  key={preset}
                  type="button"
                  disabled={submitting}
                  aria-pressed={selected}
                  onClick={() => {
                    setTimeSpent(preset);
                    setError(null);
                  }}
                  className={`px-1.5 py-0.5 rounded-[3px] text-[10.5px] font-medium tabular-nums border cursor-pointer transition-colors hover:bg-[var(--ds-surface-hovered)] focus-visible:outline-2 focus-visible:outline-[var(--ds-border-focused,#388bff)] ${
                    selected
                      ? 'bg-[var(--ds-background-selected)] border-[var(--ds-border-selected,#0c66e4)]'
                      : 'bg-[var(--ds-surface)] border-[var(--ds-border)]'
                  }`}
                  style={{
                    color: selected ? 'var(--ds-text-selected)' : 'var(--ds-text-subtle)',
                  }}
                >
                  {preset}
                </button>
              );
            })}
          </div>
        </div>

        <AdsTextField
          id={timeSpentId}
          type="text"
          isCompact
          required
          autoFocus
          isInvalid={showTimeError}
          disabled={submitting}
          value={timeSpent}
          aria-describedby={timeSpentHintId}
          onChange={(e) => {
            setTimeSpent(e.currentTarget.value);
            if (error) setError(null);
          }}
          onBlur={() => setTouched(true)}
          placeholder={t('worklog.timeSpentPlaceholder')}
        />
        <span
          id={timeSpentHintId}
          className="text-[10.5px] leading-tight"
          style={{
            color: showTimeError ? 'var(--ds-text-danger)' : 'var(--ds-text-subtlest)',
          }}
        >
          {showTimeError ? t('worklog.invalidDuration') : t('worklog.timeSpentHint')}
        </span>
      </div>

      {/* Date started & Remaining estimate side-by-side */}
      <div className="grid grid-cols-2 gap-2">
        <div className="flex flex-col gap-1 min-w-0">
          <label
            htmlFor={startedId}
            className="text-[11px] font-semibold"
            style={{ color: 'var(--ds-text-subtle)' }}
          >
            {t('worklog.started')}
          </label>
          <input
            id={startedId}
            type="datetime-local"
            disabled={submitting}
            value={started}
            onChange={(e) => setStarted(e.currentTarget.value)}
            className="ads-input h-7 px-2 text-[11.5px] w-full min-w-0"
          />
        </div>

        <div className="flex flex-col gap-1 min-w-0">
          <label
            htmlFor={adjustId}
            className="text-[11px] font-semibold"
            style={{ color: 'var(--ds-text-subtle)' }}
          >
            {t('worklog.remainingEstimate')}
          </label>
          <select
            id={adjustId}
            disabled={submitting}
            value={adjustEstimate}
            onChange={(e) => {
              setAdjustEstimate(e.currentTarget.value as WorklogAdjustEstimate);
              setAdjustDuration('');
              if (error) setError(null);
            }}
            className="ads-input h-7 px-2 text-[11.5px] w-full min-w-0 cursor-pointer"
          >
            <option value="auto">{t('worklog.adjustAuto')}</option>
            <option value="leave">{t('worklog.adjustLeave')}</option>
            <option value="new">{t('worklog.adjustNew')}</option>
            <option value="manual">{t('worklog.adjustManual')}</option>
          </select>
        </div>
      </div>

      {needsAdjustDuration && (
        <div className="flex flex-col gap-1">
          <label
            htmlFor={adjustValueId}
            className="text-[11px] font-semibold"
            style={{ color: 'var(--ds-text-subtle)' }}
          >
            {adjustEstimate === 'new' ? t('worklog.adjustNew') : t('worklog.adjustManual')}
            <span aria-hidden="true" style={{ color: 'var(--ds-text-danger)' }}>
              {' '}
              *
            </span>
          </label>
          <AdsTextField
            id={adjustValueId}
            type="text"
            isCompact
            required
            isInvalid={showAdjustError}
            disabled={submitting}
            value={adjustDuration}
            onChange={(e) => {
              setAdjustDuration(e.currentTarget.value);
              if (error) setError(null);
            }}
            placeholder={t('worklog.timeSpentPlaceholder')}
          />
        </div>
      )}

      {/* Optional work description */}
      <div className="flex flex-col gap-1">
        <label
          htmlFor={descriptionId}
          className="text-[11px] font-semibold"
          style={{ color: 'var(--ds-text-subtle)' }}
        >
          {t('worklog.description')}
        </label>
        <textarea
          id={descriptionId}
          rows={2}
          disabled={submitting}
          value={commentText}
          onChange={(e) => setCommentText(e.currentTarget.value)}
          placeholder={t('worklog.descriptionPlaceholder')}
          className="ads-input w-full px-2 py-1.5 text-[12px] leading-snug resize-y"
        />
      </div>

      {error && (
        <AdsSectionMessage appearance="error">
          <p className="m-0 text-[11.5px]">{error}</p>
        </AdsSectionMessage>
      )}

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
          {mode === 'edit' ? t('common.save') : t('worklog.logWork')}
        </AdsButton>
      </div>
    </form>
  );
}
