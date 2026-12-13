import type { CSSProperties } from 'react';

export type AdsBadgeAppearance = 'default' | 'primary' | 'important' | 'added' | 'removed';

export interface AdsBadgeProps {
  appearance?: AdsBadgeAppearance;
  max?: number;
  children: number | string;
  className?: string;
}

function getBadgeStyle(appearance: AdsBadgeAppearance): CSSProperties {
  switch (appearance) {
    case 'primary':
      return {
        backgroundColor: 'var(--ds-background-brand-bold, #0c66e4)',
        color: 'var(--ds-text-inverse, #ffffff)',
      };
    case 'important':
      return {
        backgroundColor: 'var(--ds-background-danger-bold, #c9372c)',
        color: 'var(--ds-text-inverse, #ffffff)',
      };
    case 'added':
      return {
        backgroundColor: 'var(--ds-background-success, #dcfff1)',
        color: 'var(--ds-text-success, #216e4e)',
        boxShadow: 'inset 0 0 0 1px color-mix(in srgb, currentColor 18%, transparent)',
      };
    case 'removed':
      return {
        backgroundColor: 'var(--ds-background-danger, #ffeceb)',
        color: 'var(--ds-text-danger, #ae2e24)',
        boxShadow: 'inset 0 0 0 1px color-mix(in srgb, currentColor 18%, transparent)',
      };
    case 'default':
    default:
      return {
        backgroundColor: 'var(--ds-background-neutral, rgba(9, 30, 66, 0.06))',
        color: 'var(--ds-text, #172b4d)',
        boxShadow: 'inset 0 0 0 1px color-mix(in srgb, var(--ds-border, rgba(9, 30, 66, 0.14)) 65%, transparent)',
      };
  }
}

export function AdsBadge({
  appearance = 'default',
  max = 99,
  children,
  className = '',
}: AdsBadgeProps) {
  const displayValue =
    typeof children === 'number' && max > 0 && children > max ? `${max}+` : children;

  return (
    <span
      className={`inline-flex items-center justify-center min-w-[20px] h-4 px-1.5 rounded-full text-[11px] font-semibold leading-none tracking-[-0.01em] tabular-nums shrink-0 ${className}`.trim()}
      style={getBadgeStyle(appearance)}
    >
      {displayValue}
    </span>
  );
}
