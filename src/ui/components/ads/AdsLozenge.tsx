import type { CSSProperties, ReactNode } from 'react';

export type AdsLozengeAppearance =
  | 'default'
  | 'inprogress'
  | 'success'
  | 'removed'
  | 'moved'
  | 'new';

export interface AdsLozengeProps {
  appearance?: AdsLozengeAppearance;
  isBold?: boolean;
  size?: 'default' | 'compact';
  maxWidth?: 'default' | 'none';
  children: ReactNode;
  className?: string;
}

function getLozengeStyle(appearance: AdsLozengeAppearance, isBold: boolean): CSSProperties {
  if (isBold) {
    switch (appearance) {
      case 'inprogress':
        return {
          backgroundColor: 'var(--ds-background-information-bold, #0c66e4)',
          color: 'var(--ds-text-inverse, #ffffff)',
        };
      case 'success':
        return {
          backgroundColor: 'var(--ds-background-success-bold, #1f845a)',
          color: 'var(--ds-text-inverse, #ffffff)',
        };
      case 'removed':
        return {
          backgroundColor: 'var(--ds-background-danger-bold, #c9372c)',
          color: 'var(--ds-text-inverse, #ffffff)',
        };
      case 'moved':
        return {
          backgroundColor: 'var(--ds-background-warning-bold, #f5cd47)',
          color: 'var(--ds-text-warning-inverse, #172b4d)',
        };
      case 'new':
        return {
          backgroundColor: 'var(--ds-background-discovery-bold, #6e5dc6)',
          color: 'var(--ds-text-inverse, #ffffff)',
        };
      case 'default':
      default:
        return {
          backgroundColor: 'var(--ds-background-neutral-bold, #44546f)',
          color: 'var(--ds-text-inverse, #ffffff)',
        };
    }
  }

  switch (appearance) {
    case 'inprogress':
      return {
        backgroundColor: 'var(--ds-background-information, #e9f2ff)',
        color: 'var(--ds-text-information, #0055cc)',
        boxShadow: 'inset 0 0 0 1px color-mix(in srgb, currentColor 18%, transparent)',
      };
    case 'success':
      return {
        backgroundColor: 'var(--ds-background-success, #dcfff1)',
        color: 'var(--ds-text-success, #216e4e)',
        boxShadow: 'inset 0 0 0 1px color-mix(in srgb, currentColor 18%, transparent)',
      };
    case 'removed':
      return {
        backgroundColor: 'var(--ds-background-danger, #ffeceb)',
        color: 'var(--ds-text-danger, #ae2e24)',
        boxShadow: 'inset 0 0 0 1px color-mix(in srgb, currentColor 20%, transparent)',
      };
    case 'moved':
      return {
        backgroundColor: 'var(--ds-background-warning, #fff7d6)',
        color: 'var(--ds-text-warning, #a54800)',
        boxShadow: 'inset 0 0 0 1px color-mix(in srgb, currentColor 20%, transparent)',
      };
    case 'new':
      return {
        backgroundColor: 'var(--ds-background-discovery, #f3f0ff)',
        color: 'var(--ds-text-discovery, #5e4db2)',
        boxShadow: 'inset 0 0 0 1px color-mix(in srgb, currentColor 18%, transparent)',
      };
    case 'default':
    default:
      return {
        backgroundColor: 'var(--ds-background-neutral, rgba(9, 30, 66, 0.06))',
        color: 'var(--ds-text-subtle, #44546f)',
        boxShadow: 'inset 0 0 0 1px color-mix(in srgb, var(--ds-border, rgba(9, 30, 66, 0.14)) 65%, transparent)',
      };
  }
}

export function AdsLozenge({
  appearance = 'default',
  isBold = false,
  size = 'default',
  maxWidth = 'default',
  children,
  className = '',
}: AdsLozengeProps) {
  const sizeClass =
    size === 'compact'
      ? 'h-[16px] text-[10px] tracking-[0.015em]'
      : 'h-[18px] text-[11px] tracking-[0.02em]';
  const maxWidthClass = maxWidth === 'none' ? 'max-w-full' : 'max-w-[160px]';

  return (
    <span
      className={`inline-flex items-center px-1.5 rounded-[3px] font-bold uppercase leading-none tabular-nums whitespace-nowrap shrink-0 ${sizeClass} ${maxWidthClass} ${className}`.trim()}
      style={getLozengeStyle(appearance, isBold)}
    >
      <span className="truncate leading-[14px]">{children}</span>
    </span>
  );
}
