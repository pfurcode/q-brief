import { AlertCircle, AlertTriangle, CheckCircle2, Clock, PauseCircle } from 'lucide-react';
import type { SlaMetric } from '../../core/api/jsm.ts';
import { AdsLozenge, type AdsLozengeAppearance } from './ads/index.ts';

const SLA_WARNING_THRESHOLD_MS = 30 * 60_000;

export interface SlaBadgeProps {
  sla: SlaMetric;
  className?: string;
}

function formatMillisFallback(millis?: number): string | null {
  if (typeof millis !== 'number' || Number.isNaN(millis)) {
    return null;
  }
  const sign = millis < 0 ? '-' : '';
  const absMinutes = Math.round(Math.abs(millis) / 60_000);
  if (absMinutes < 60) {
    return `${sign}${absMinutes}m`;
  }
  const hours = Math.floor(absMinutes / 60);
  const minutes = absMinutes % 60;
  return minutes > 0 ? `${sign}${hours}h ${minutes}m` : `${sign}${hours}h`;
}

function getSlaDisplay(sla: SlaMetric): {
  iconColor: string;
  labelColor: string;
  labelWeight: string;
  appearance: AdsLozengeAppearance;
  isBold: boolean;
  stateLabel: string;
  Icon: typeof Clock;
} {
  if (sla.breached) {
    return {
      iconColor: 'var(--ds-icon-danger)',
      labelColor: 'var(--ds-text-danger)',
      labelWeight: 'font-medium',
      appearance: 'removed',
      isBold: true,
      stateLabel: 'Breached',
      Icon: AlertCircle,
    };
  }
  if (sla.paused) {
    return {
      iconColor: 'var(--ds-icon-subtle)',
      labelColor: 'var(--ds-text-subtle)',
      labelWeight: 'font-normal',
      appearance: 'default',
      isBold: false,
      stateLabel: 'Paused',
      Icon: PauseCircle,
    };
  }
  if (sla.completed) {
    return {
      iconColor: 'var(--ds-icon-success)',
      labelColor: 'var(--ds-text)',
      labelWeight: 'font-normal',
      appearance: 'success',
      isBold: false,
      stateLabel: 'Met',
      Icon: CheckCircle2,
    };
  }
  if (
    typeof sla.remainingMillis === 'number' &&
    !Number.isNaN(sla.remainingMillis) &&
    sla.remainingMillis >= 0 &&
    sla.remainingMillis <= SLA_WARNING_THRESHOLD_MS
  ) {
    return {
      iconColor: 'var(--ds-icon-warning)',
      labelColor: 'var(--ds-text)',
      labelWeight: 'font-medium',
      appearance: 'moved',
      isBold: true,
      stateLabel: 'At risk',
      Icon: AlertTriangle,
    };
  }
  return {
    iconColor: 'var(--ds-icon-information)',
    labelColor: 'var(--ds-text)',
    labelWeight: 'font-normal',
    appearance: 'inprogress',
    isBold: false,
    stateLabel: 'Ongoing',
    Icon: Clock,
  };
}

export function SlaBadge({ sla, className = '' }: SlaBadgeProps) {
  const { iconColor, labelColor, labelWeight, appearance, isBold, stateLabel, Icon } =
    getSlaDisplay(sla);
  const remainingText =
    sla.friendlyRemaining?.trim() || formatMillisFallback(sla.remainingMillis) || stateLabel;

  return (
    <div
      className={`flex items-center justify-between gap-1.5 py-1.5 min-w-0 ${className}`.trim()}
      title={`${sla.name}: ${remainingText} (${stateLabel})`}
    >
      <div className="flex items-center gap-1.5 min-w-0">
        <Icon
          className="w-[13px] h-[13px] block shrink-0"
          style={{ color: iconColor }}
          aria-hidden="true"
        />
        <span
          className={`text-[12px] leading-[16px] truncate ${labelWeight}`}
          style={{ color: labelColor }}
        >
          {sla.name || 'SLA'}
        </span>
      </div>
      <span className="inline-flex items-center shrink-0">
        <AdsLozenge appearance={appearance} isBold={isBold} className="tabular-nums">
          {remainingText}
        </AdsLozenge>
      </span>
    </div>
  );
}
