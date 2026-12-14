import { ChevronDown, Eye, RotateCcw } from 'lucide-react';
import { useI18n } from '../core/i18n/index.tsx';
import type { MessageKey } from '../core/i18n/messages.ts';
import { updateSyncConfig } from '../core/storage/repo';
import {
  DEFAULT_DISPLAY_OPTIONS,
  DEFAULT_PAGE_SIZE,
  PAGE_SIZE_OPTIONS,
  sanitizeDisplayOptions,
  type DisplayOptions,
  type SyncStorageSchema,
} from '../core/storage/schema';
import { AdsButton, AdsLozenge } from '../ui/components/ads';

interface DisplaySectionProps {
  syncConfig: SyncStorageSchema;
  onSyncConfigChange: (next: SyncStorageSchema) => void;
}

type BooleanDisplayKey = Exclude<keyof DisplayOptions, 'pageSize'>;

interface DisplayToggleDef {
  key: BooleanDisplayKey;
  labelKey: MessageKey;
}

const DETAIL_TOGGLES: readonly DisplayToggleDef[] = [
  { key: 'showLabels', labelKey: 'display.field.labels' },
  { key: 'showReporter', labelKey: 'display.field.reporter' },
  { key: 'showAssignee', labelKey: 'display.field.assignee' },
  { key: 'showPriority', labelKey: 'display.field.priority' },
  { key: 'showDates', labelKey: 'display.field.dates' },
  { key: 'showSlas', labelKey: 'display.field.slas' },
  { key: 'showRelatedIssues', labelKey: 'display.field.relatedIssues' },
  { key: 'showAttachments', labelKey: 'display.field.attachments' },
];

const LIST_TOGGLES: readonly DisplayToggleDef[] = [
  { key: 'listShowStatus', labelKey: 'display.field.listStatus' },
  { key: 'listShowAssignee', labelKey: 'display.field.assignee' },
  { key: 'listShowPriority', labelKey: 'display.field.priority' },
  { key: 'listShowUpdated', labelKey: 'display.field.listUpdated' },
];

const ALL_KEYS: readonly BooleanDisplayKey[] = [
  ...DETAIL_TOGGLES.map((item) => item.key),
  ...LIST_TOGGLES.map((item) => item.key),
];

export function DisplaySection({ syncConfig, onSyncConfigChange }: DisplaySectionProps) {
  const { t } = useI18n();
  const display = sanitizeDisplayOptions(syncConfig.ui.display);
  const enabledCount = ALL_KEYS.reduce((acc, key) => acc + (display[key] ? 1 : 0), 0);
  const hasCustomizations =
    enabledCount < ALL_KEYS.length || display.pageSize !== DEFAULT_DISPLAY_OPTIONS.pageSize;

  const updateDisplay = async (patch: Partial<DisplayOptions>) => {
    const next = await updateSyncConfig((prev) => ({
      ...prev,
      ui: {
        ...prev.ui,
        display: {
          ...sanitizeDisplayOptions(prev.ui.display),
          ...patch,
        },
      },
    }));
    onSyncConfigChange(next);
  };

  const handleReset = () => {
    void updateDisplay({ ...DEFAULT_DISPLAY_OPTIONS });
  };

  return (
    <section className="rounded-[8px] border border-[var(--ds-border,#091e4224)] bg-[var(--ds-surface,#ffffff)] shadow-[0_1px_2px_rgba(9,30,66,0.06)] overflow-hidden">
      <div className="px-[var(--options-card-inset)] py-4.5 border-b border-[var(--ds-border,#091e4224)] flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <Eye className="w-4 h-4 shrink-0 text-[var(--ds-icon-brand,#0c66e4)]" />
          <h2 className="text-[15px] font-semibold text-[var(--ds-text,#172b4d)] m-0">
            {t('display.title')}
          </h2>
          <AdsLozenge appearance={hasCustomizations ? 'inprogress' : 'default'}>
            {t('display.countBadge', { enabled: enabledCount, total: ALL_KEYS.length })}
          </AdsLozenge>
        </div>
        {hasCustomizations && (
          <AdsButton
            appearance="subtle"
            spacing="compact"
            className="gridline-subtle-trail"
            iconBefore={<RotateCcw className="w-3 h-3 shrink-0" />}
            onClick={handleReset}
            title={t('display.resetTooltip')}
          >
            {t('common.reset')}
          </AdsButton>
        )}
      </div>

      <div className="divide-y divide-[var(--ds-border,#091e4224)]">
        {/* Ticket detail visibility */}
        <div className="px-[var(--options-card-inset)] py-5 flex flex-col gap-3.5">
          <div>
            <div className="text-[13px] font-medium text-[var(--ds-text,#172b4d)]">
              {t('display.ticketDetailsTitle')}
            </div>
            <div className="text-xs text-[var(--ds-text-subtlest,#626f86)] mt-0.5">
              {t('display.ticketDetailsHint')}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            {DETAIL_TOGGLES.map(({ key, labelKey }) => {
              const checked = display[key];
              return (
                <label
                  key={key}
                  className={`flex items-center gap-2.5 px-3 py-2 rounded-[6px] border text-xs cursor-pointer select-none transition-colors ${
                    checked
                      ? 'border-[var(--ds-border,#091e4224)] bg-[var(--ds-surface,#ffffff)] hover:bg-[var(--ds-surface-hovered,#f7f8f9)] text-[var(--ds-text,#172b4d)]'
                      : 'border-[var(--ds-border,#091e4224)] bg-[var(--ds-surface-sunken,#f7f8f9)] text-[var(--ds-text-subtle,#44546f)] hover:text-[var(--ds-text,#172b4d)]'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={(e) => void updateDisplay({ [key]: e.target.checked })}
                    className="w-3.5 h-3.5 shrink-0 rounded-[3px] cursor-pointer accent-[var(--ds-background-brand-bold,#0c66e4)]"
                  />
                  <span className="truncate font-medium">{t(labelKey)}</span>
                </label>
              );
            })}
          </div>
        </div>

        {/* Issue list row visibility */}
        <div className="px-[var(--options-card-inset)] py-5 flex flex-col gap-3.5">
          <div>
            <div className="text-[13px] font-medium text-[var(--ds-text,#172b4d)]">
              {t('display.issueListTitle')}
            </div>
            <div className="text-xs text-[var(--ds-text-subtlest,#626f86)] mt-0.5">
              {t('display.issueListHint')}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            {LIST_TOGGLES.map(({ key, labelKey }) => {
              const checked = display[key];
              return (
                <label
                  key={key}
                  className={`flex items-center gap-2.5 px-3 py-2 rounded-[6px] border text-xs cursor-pointer select-none transition-colors ${
                    checked
                      ? 'border-[var(--ds-border,#091e4224)] bg-[var(--ds-surface,#ffffff)] hover:bg-[var(--ds-surface-hovered,#f7f8f9)] text-[var(--ds-text,#172b4d)]'
                      : 'border-[var(--ds-border,#091e4224)] bg-[var(--ds-surface-sunken,#f7f8f9)] text-[var(--ds-text-subtle,#44546f)] hover:text-[var(--ds-text,#172b4d)]'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={(e) => void updateDisplay({ [key]: e.target.checked })}
                    className="w-3.5 h-3.5 shrink-0 rounded-[3px] cursor-pointer accent-[var(--ds-background-brand-bold,#0c66e4)]"
                  />
                  <span className="truncate font-medium">{t(labelKey)}</span>
                </label>
              );
            })}
          </div>
        </div>

        {/* Issue list pagination */}
        <div className="px-[var(--options-card-inset)] py-5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <label
              htmlFor="qbrief-page-size-select"
              className="text-[13px] font-medium text-[var(--ds-text,#172b4d)] block"
            >
              {t('display.paginationTitle')}
            </label>
            <div className="text-xs text-[var(--ds-text-subtlest,#626f86)] mt-0.5">
              {t('display.paginationHint')}
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <span className="text-xs text-[var(--ds-text-subtle,#44546f)]">
              {t('display.pageSizeLabel')}
            </span>
            <div className="relative inline-flex items-center">
              <select
                id="qbrief-page-size-select"
                aria-label={t('display.pageSizeLabel')}
                value={display.pageSize}
                onChange={(e) => {
                  const nextSize = Number(e.target.value);
                  if (Number.isFinite(nextSize)) {
                    void updateDisplay({ pageSize: nextSize });
                  }
                }}
                className="ads-select h-8 pl-2.5 pr-7 text-xs font-medium min-w-[152px]"
              >
                {PAGE_SIZE_OPTIONS.map((count) => (
                  <option key={count} value={count}>
                    {count === DEFAULT_PAGE_SIZE
                      ? `${t('display.pageSizeOption', { count })} (${t('common.default')})`
                      : t('display.pageSizeOption', { count })}
                  </option>
                ))}
              </select>
              <ChevronDown
                className="w-3.5 h-3.5 absolute right-2 pointer-events-none"
                strokeWidth={2}
                style={{ color: 'var(--ds-icon-subtle)' }}
                aria-hidden="true"
              />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
