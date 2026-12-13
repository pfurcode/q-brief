import { useState } from 'react';
import { Bell, ChevronDown, Clock, Globe, Monitor, Moon, SlidersHorizontal, Sun } from 'lucide-react';
import { LANGUAGE_OPTIONS, useI18n } from '../core/i18n/index.tsx';
import type { MessageKey } from '../core/i18n/messages.ts';
import { sendRuntimeMessage } from '../core/messaging/bus';
import { updateSyncConfig } from '../core/storage/repo';
import type {
  BadgeCountMode,
  LocaleSetting,
  NotificationConfig,
  SyncStorageSchema,
  ThemeMode,
  WorkHoursConfig,
} from '../core/storage/schema';
import { AdsSectionMessage, AdsTextField } from '../ui/components/ads';
import { applyTheme } from '../ui/theme';

interface ScheduleSectionProps {
  syncConfig: SyncStorageSchema;
  onSyncConfigChange: (next: SyncStorageSchema) => void;
}

const POLL_INTERVALS = [1, 2, 3, 5, 10, 15] as const;
const BATCH_THRESHOLDS = [2, 3, 5, 10] as const;

const NOTIFICATION_TRIGGERS: {
  field: 'onNewIssue' | 'onStatusChanged' | 'onReassignedToMe';
  labelKey: MessageKey;
}[] = [
  { field: 'onNewIssue', labelKey: 'options.notifyNewIssue' },
  { field: 'onStatusChanged', labelKey: 'options.notifyStatusChanged' },
  { field: 'onReassignedToMe', labelKey: 'options.notifyReassigned' },
];

const WEEKDAYS: { shortKey: MessageKey; fullKey: MessageKey; day: number }[] = [
  { shortKey: 'options.weekday.mon.short', fullKey: 'options.weekday.mon.full', day: 1 },
  { shortKey: 'options.weekday.tue.short', fullKey: 'options.weekday.tue.full', day: 2 },
  { shortKey: 'options.weekday.wed.short', fullKey: 'options.weekday.wed.full', day: 3 },
  { shortKey: 'options.weekday.thu.short', fullKey: 'options.weekday.thu.full', day: 4 },
  { shortKey: 'options.weekday.fri.short', fullKey: 'options.weekday.fri.full', day: 5 },
  { shortKey: 'options.weekday.sat.short', fullKey: 'options.weekday.sat.full', day: 6 },
  { shortKey: 'options.weekday.sun.short', fullKey: 'options.weekday.sun.full', day: 0 },
];

const THEME_OPTIONS: { value: ThemeMode; label: string; icon: typeof Sun }[] = [
  { value: 'auto', label: 'Auto', icon: Monitor },
  { value: 'light', label: 'Light', icon: Sun },
  { value: 'dark', label: 'Dark', icon: Moon },
];

function CompactSwitch({
  checked,
  label,
  onChange,
}: {
  checked: boolean;
  label: string;
  onChange: (next: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className="relative inline-flex items-center w-8 h-4.5 rounded-full border-0 p-0.5 cursor-pointer transition-colors shrink-0 focus-visible:outline-2 focus-visible:outline-[var(--ds-border-focused,#388bff)] focus-visible:outline-offset-2"
      style={{
        backgroundColor: checked
          ? 'var(--ds-background-brand-bold, #0c66e4)'
          : 'var(--ds-background-neutral-bold, #626f86)',
      }}
    >
      <span
        aria-hidden="true"
        className={`block w-3.5 h-3.5 rounded-full transition-transform ${
          checked ? 'translate-x-3.5' : 'translate-x-0'
        }`}
        style={{ backgroundColor: 'var(--ds-surface, #ffffff)' }}
      />
    </button>
  );
}

export function ScheduleSection({ syncConfig, onSyncConfigChange }: ScheduleSectionProps) {
  const { t } = useI18n();
  const [notificationError, setNotificationError] = useState<string | null>(null);

  const handleIntervalChange = async (intervalMinutes: number) => {
    const next = await updateSyncConfig((prev) => ({
      ...prev,
      polling: { ...prev.polling, intervalMinutes },
    }));
    onSyncConfigChange(next);
    void sendRuntimeMessage({ type: 'SYNC_ALARM' });
  };

  const handleBadgeModeChange = async (badgeMode: BadgeCountMode) => {
    const next = await updateSyncConfig((prev) => ({
      ...prev,
      ui: { ...prev.ui, badgeMode },
    }));
    onSyncConfigChange(next);
  };

  const updateWorkHours = async (patch: Partial<WorkHoursConfig>) => {
    const next = await updateSyncConfig((prev) => ({
      ...prev,
      workHours: {
        ...prev.workHours,
        ...patch,
      },
    }));
    onSyncConfigChange(next);
    void sendRuntimeMessage({ type: 'SYNC_ALARM' });
  };

  const handleToggleDay = (day: number) => {
    const exists = syncConfig.workHours.days.includes(day);
    const nextDays = exists
      ? syncConfig.workHours.days.filter((d) => d !== day)
      : [...syncConfig.workHours.days, day];
    void updateWorkHours({ days: nextDays });
  };

  const updateNotifications = async (patch: Partial<NotificationConfig>) => {
    const next = await updateSyncConfig((prev) => ({
      ...prev,
      notifications: {
        ...prev.notifications,
        ...patch,
      },
    }));
    onSyncConfigChange(next);
  };

  const handleToggleNotificationsMaster = async (enabled: boolean) => {
    setNotificationError(null);
    if (enabled) {
      if (typeof chrome !== 'undefined' && chrome.permissions?.request) {
        try {
          const granted = await chrome.permissions.request({
            permissions: ['notifications'],
          });
          if (!granted) {
            setNotificationError(
              'Notification permission was denied. Allow notifications in Chrome to enable desktop alerts.',
            );
            return;
          }
        } catch (err) {
          setNotificationError(
            err instanceof Error
              ? err.message
              : 'Could not request Chrome notification permission.',
          );
          return;
        }
      }
    }
    await updateNotifications({ enabled });
  };

  const handleThemeChange = async (theme: ThemeMode) => {
    applyTheme(theme);
    const next = await updateSyncConfig((prev) => ({
      ...prev,
      ui: { ...prev.ui, theme },
    }));
    onSyncConfigChange(next);
  };

  const handleLocaleChange = async (locale: LocaleSetting) => {
    const next = await updateSyncConfig((prev) => ({
      ...prev,
      ui: { ...prev.ui, locale },
    }));
    onSyncConfigChange(next);
  };

  return (
    <section className="rounded-[8px] border border-[var(--ds-border,#091e4224)] bg-[var(--ds-surface,#ffffff)] shadow-[0_1px_2px_rgba(9,30,66,0.06)] overflow-hidden">
      <div className="px-[var(--options-card-inset)] py-4.5 border-b border-[var(--ds-border,#091e4224)] flex items-center gap-2.5">
        <SlidersHorizontal className="w-4 h-4 shrink-0 text-[var(--ds-icon-brand,#0c66e4)]" />
        <h2 className="text-[15px] font-semibold text-[var(--ds-text,#172b4d)] m-0">
          {t('options.preferences')}
        </h2>
      </div>

      <div className="divide-y divide-[var(--ds-border,#091e4224)]">
        {/* Theme */}
        <div className="px-[var(--options-card-inset)] py-4.5 flex flex-wrap items-center justify-between gap-3">
          <span className="text-[13px] font-medium text-[var(--ds-text,#172b4d)]">
            {t('options.theme')}
          </span>
          <div
            className="inline-flex items-center p-0.5 rounded-[6px] bg-[var(--ds-surface-sunken,#f7f8f9)] border border-[var(--ds-border,#091e4224)]"
            role="radiogroup"
            aria-label={t('options.theme')}
          >
            {THEME_OPTIONS.map(({ value, icon: Icon }) => {
              const selected = syncConfig.ui.theme === value;
              const labelKey =
                value === 'auto'
                  ? 'options.theme.auto'
                  : value === 'light'
                    ? 'options.theme.light'
                    : 'options.theme.dark';
              return (
                <button
                  key={value}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => void handleThemeChange(value)}
                  className={`inline-flex items-center gap-1.5 h-7 px-2.5 rounded-[4px] text-xs font-medium border-0 cursor-pointer transition-colors focus-visible:outline-2 focus-visible:outline-[var(--ds-border-focused,#388bff)] ${
                    selected
                      ? 'bg-[var(--ds-surface,#ffffff)] text-[var(--ds-text-selected,#0c66e4)] shadow-xs'
                      : 'bg-transparent text-[var(--ds-text-subtle,#44546f)] hover:text-[var(--ds-text,#172b4d)]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span>{t(labelKey)}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Language */}
        <div className="px-[var(--options-card-inset)] py-4.5 flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex items-center gap-2.5 min-w-0">
            <Globe className="w-4 h-4 shrink-0 text-[var(--ds-icon-subtle,#626f86)]" />
            <label
              htmlFor="qbrief-locale-select"
              className="text-[13px] font-medium text-[var(--ds-text,#172b4d)]"
            >
              {t('options.language')}
            </label>
          </div>
          <div className="relative inline-flex items-center">
            <select
              id="qbrief-locale-select"
              value={syncConfig.ui.locale ?? 'auto'}
              onChange={(e) => void handleLocaleChange(e.target.value as LocaleSetting)}
              className="ads-select h-8 pl-2.5 pr-7 text-xs font-medium min-w-[152px]"
            >
              {LANGUAGE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.value === 'auto' ? t('options.language.auto') : opt.label}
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

        {/* Polling Interval */}
        <div className="px-[var(--options-card-inset)] py-5 flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[13px] font-medium text-[var(--ds-text,#172b4d)]">
              {t('options.pollInterval')}
            </span>
            <span className="text-xs text-[var(--ds-text-subtlest,#626f86)]">
              {syncConfig.polling.intervalMinutes === 1
                ? t('options.everyMin', { count: syncConfig.polling.intervalMinutes })
                : t('options.everyMins', { count: syncConfig.polling.intervalMinutes })}
            </span>
          </div>
          <div
            className="grid grid-cols-6 gap-2"
            role="radiogroup"
            aria-label={t('options.pollIntervalAria')}
          >
            {POLL_INTERVALS.map((mins) => {
              const selected = syncConfig.polling.intervalMinutes === mins;
              return (
                <button
                  key={mins}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => void handleIntervalChange(mins)}
                  className={`h-8.5 rounded-[6px] text-xs font-medium border cursor-pointer transition-colors focus-visible:outline-2 focus-visible:outline-[var(--ds-border-focused,#388bff)] ${
                    selected
                      ? 'bg-[var(--ds-background-selected,#e9f2ff)] border-[var(--ds-border-selected,#0c66e4)] text-[var(--ds-text-selected,#0c66e4)]'
                      : 'bg-[var(--ds-surface-sunken,#f7f8f9)] border-[var(--ds-border,#091e4224)] text-[var(--ds-text-subtle,#44546f)] hover:text-[var(--ds-text,#172b4d)]'
                  }`}
                >
                  {mins}m
                </button>
              );
            })}
          </div>
        </div>

        {/* Toolbar Badge Mode */}
        <div className="px-[var(--options-card-inset)] py-4.5 flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-[13px] font-medium text-[var(--ds-text,#172b4d)]">
              {t('options.toolbarBadge')}
            </div>
            <div className="text-xs text-[var(--ds-text-subtlest,#626f86)] mt-0.5">
              {syncConfig.ui.badgeMode === 'total'
                ? t('options.toolbarBadgeTotalHint')
                : t('options.toolbarBadgeUnreadHint')}
            </div>
          </div>
          <div
            className="inline-flex items-center p-0.5 rounded-[6px] bg-[var(--ds-surface-sunken,#f7f8f9)] border border-[var(--ds-border,#091e4224)] shrink-0"
            role="radiogroup"
            aria-label={t('options.toolbarBadgeAria')}
          >
            {(
              [
                { value: 'total', label: t('options.badgeTotal') },
                { value: 'unread', label: t('options.badgeUnread') },
              ] as const
            ).map((option) => {
              const selected = syncConfig.ui.badgeMode === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => void handleBadgeModeChange(option.value)}
                  className={`h-7 px-3 rounded-[4px] text-xs font-medium border-0 cursor-pointer transition-colors focus-visible:outline-2 focus-visible:outline-[var(--ds-border-focused,#388bff)] ${
                    selected
                      ? 'bg-[var(--ds-surface,#ffffff)] text-[var(--ds-text-selected,#0c66e4)] shadow-xs'
                      : 'bg-transparent text-[var(--ds-text-subtle,#44546f)] hover:text-[var(--ds-text,#172b4d)]'
                  }`}
                >
                  {option.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Desktop Notifications */}
        <div className="px-[var(--options-card-inset)] py-5 flex flex-col gap-3.5">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-2.5 min-w-0">
              <Bell className="w-4 h-4 text-[var(--ds-icon-subtle,#44546f)] shrink-0" />
              <div className="min-w-0">
                <div className="text-[13px] font-medium text-[var(--ds-text,#172b4d)]">
                  {t('options.desktopAlerts')}
                </div>
                <div className="text-xs text-[var(--ds-text-subtlest,#626f86)] mt-0.5">
                  {t('options.desktopAlertsHint')}
                </div>
              </div>
            </div>
            <CompactSwitch
              checked={syncConfig.notifications.enabled}
              label={t('options.desktopAlertsSwitchAria')}
              onChange={(next) => void handleToggleNotificationsMaster(next)}
            />
          </div>

          {notificationError && (
            <AdsSectionMessage appearance="warning">
              <p className="m-0 text-xs">{notificationError}</p>
            </AdsSectionMessage>
          )}

          {syncConfig.notifications.enabled && (
            <div className="rounded-[6px] border border-[var(--ds-border,#091e4224)] bg-[var(--ds-surface-sunken,#f7f8f9)] p-3.5 flex flex-col gap-3.5">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                {NOTIFICATION_TRIGGERS.map(({ field, labelKey }) => (
                  <label
                    key={field}
                    className="inline-flex items-center gap-1.5 text-xs cursor-pointer select-none text-[var(--ds-text,#172b4d)]"
                  >
                    <input
                      type="checkbox"
                      checked={syncConfig.notifications[field]}
                      onChange={(e) => void updateNotifications({ [field]: e.target.checked })}
                      className="w-3.5 h-3.5 rounded-[3px] cursor-pointer accent-[var(--ds-background-brand-bold,#0c66e4)]"
                    />
                    <span>{t(labelKey)}</span>
                  </label>
                ))}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs text-[var(--ds-text-subtle,#44546f)]">
                  {t('options.bundleSummaryAt')}
                </span>
                <div
                  className="inline-flex items-center gap-1.5"
                  role="radiogroup"
                  aria-label={t('options.bundleThresholdAria')}
                >
                  {BATCH_THRESHOLDS.map((count) => {
                    const selected = syncConfig.notifications.batchThreshold === count;
                    return (
                      <button
                        key={count}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        onClick={() => void updateNotifications({ batchThreshold: count })}
                        className={`h-7 px-2.5 rounded-[5px] text-xs font-medium border cursor-pointer transition-colors focus-visible:outline-2 focus-visible:outline-[var(--ds-border-focused,#388bff)] ${
                          selected
                            ? 'bg-[var(--ds-background-selected,#e9f2ff)] border-[var(--ds-border-selected,#0c66e4)] text-[var(--ds-text-selected,#0c66e4)]'
                            : 'bg-[var(--ds-surface,#ffffff)] border-[var(--ds-border,#091e4224)] text-[var(--ds-text-subtle,#44546f)] hover:text-[var(--ds-text,#172b4d)]'
                        }`}
                      >
                        {count}+
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Work Hours Schedule */}
        <div className="px-[var(--options-card-inset)] py-5 flex flex-col gap-3.5">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-2.5 min-w-0">
              <Clock className="w-4 h-4 text-[var(--ds-icon-subtle,#44546f)] shrink-0" />
              <div className="min-w-0">
                <div className="text-[13px] font-medium text-[var(--ds-text,#172b4d)]">
                  {t('options.workHoursOnly')}
                </div>
                <div className="text-xs text-[var(--ds-text-subtlest,#626f86)] mt-0.5">
                  {t('options.workHoursHint')}
                </div>
              </div>
            </div>
            <CompactSwitch
              checked={syncConfig.workHours.enabled}
              label={t('options.workHoursSwitchAria')}
              onChange={(next) => void updateWorkHours({ enabled: next })}
            />
          </div>

          {syncConfig.workHours.enabled && (
            <div className="rounded-[6px] border border-[var(--ds-border,#091e4224)] bg-[var(--ds-surface-sunken,#f7f8f9)] p-3.5 flex flex-col gap-3.5">
              <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2.5">
                <AdsTextField
                  id="qbrief-work-start"
                  name="workStartTime"
                  type="time"
                  aria-label={t('options.workHoursStartAria')}
                  value={syncConfig.workHours.startTime}
                  onChange={(e) => void updateWorkHours({ startTime: e.currentTarget.value })}
                />
                <span className="text-xs text-[var(--ds-text-subtlest,#626f86)]">
                  {t('options.workHoursTo')}
                </span>
                <AdsTextField
                  id="qbrief-work-end"
                  name="workEndTime"
                  type="time"
                  aria-label={t('options.workHoursEndAria')}
                  value={syncConfig.workHours.endTime}
                  onChange={(e) => void updateWorkHours({ endTime: e.currentTarget.value })}
                />
              </div>

              <div
                className="grid grid-cols-7 gap-1.5"
                role="group"
                aria-label={t('options.workDaysAria')}
              >
                {WEEKDAYS.map(({ shortKey, fullKey, day }) => {
                  const active = syncConfig.workHours.days.includes(day);
                  const full = t(fullKey);
                  return (
                    <button
                      key={day}
                      type="button"
                      title={full}
                      aria-label={full}
                      aria-pressed={active}
                      onClick={() => handleToggleDay(day)}
                      className={`h-8.5 rounded-[6px] text-xs font-semibold border cursor-pointer transition-colors focus-visible:outline-2 focus-visible:outline-[var(--ds-border-focused,#388bff)] ${
                        active
                          ? 'bg-[var(--ds-background-brand-bold,#0c66e4)] border-[var(--ds-background-brand-bold,#0c66e4)] text-[var(--ds-text-inverse,#ffffff)]'
                          : 'bg-[var(--ds-surface,#ffffff)] border-[var(--ds-border,#091e4224)] text-[var(--ds-text-subtle,#44546f)] hover:text-[var(--ds-text,#172b4d)]'
                      }`}
                    >
                      {t(shortKey)}
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs text-[var(--ds-text-subtle,#44546f)]">
                  {t('options.offHoursBadge')}
                </span>
                <div
                  className="inline-flex items-center p-0.5 rounded-[6px] bg-[var(--ds-surface,#ffffff)] border border-[var(--ds-border,#091e4224)]"
                  role="radiogroup"
                  aria-label={t('options.offHoursBadgeAria')}
                >
                  {(
                    [
                      { value: 'hide', label: t('options.offHoursHide') },
                      { value: 'dim', label: t('options.offHoursDim') },
                    ] as const
                  ).map((option) => {
                    const selected = syncConfig.workHours.offHoursBadge === option.value;
                    return (
                      <button
                        key={option.value}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        onClick={() => void updateWorkHours({ offHoursBadge: option.value })}
                        className={`h-7 px-3 rounded-[4px] text-xs font-medium border-0 cursor-pointer transition-colors focus-visible:outline-2 focus-visible:outline-[var(--ds-border-focused,#388bff)] ${
                          selected
                            ? 'bg-[var(--ds-background-selected,#e9f2ff)] text-[var(--ds-text-selected,#0c66e4)]'
                            : 'bg-transparent text-[var(--ds-text-subtle,#44546f)] hover:text-[var(--ds-text,#172b4d)]'
                        }`}
                      >
                        {option.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
