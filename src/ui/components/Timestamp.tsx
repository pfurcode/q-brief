import { useSyncExternalStore, type CSSProperties, type KeyboardEvent, type MouseEvent } from 'react';
import {
  formatFullTimestamp,
  formatRelativeTime,
  formatShortDate,
  getDateDisplayMode,
  parseDateValue,
  subscribeDateDisplayMode,
  toggleDateDisplayMode,
} from '../utils/dateFormat.ts';

export interface TimestampProps {
  /** ISO date/datetime string or epoch milliseconds. */
  value?: string | number | null;
  /** Render date without time component (for date-only fields like ADF date pills). */
  dateOnly?: boolean;
  /** Optional default text shown before clicking (defaults to relative time, or short date for date-only). */
  defaultDisplay?: string;
  /** Optional prefix rendered inside the button before the formatted value (e.g. "Synced "). */
  prefix?: string;
  /** Optional suffix rendered inside the button after the formatted value (e.g. " (edited)"). */
  suffix?: string;
  /** Fallback text when value is missing or invalid; if omitted, renders null. */
  fallback?: string;
  /** Stop click/keyboard propagation when rendered inside a clickable row. */
  stopPropagation?: boolean;
  className?: string;
  style?: CSSProperties;
}

export function Timestamp({
  value,
  dateOnly = false,
  defaultDisplay,
  prefix = '',
  suffix = '',
  fallback,
  stopPropagation = false,
  className = '',
  style,
}: TimestampProps) {
  const mode = useSyncExternalStore(
    subscribeDateDisplayMode,
    getDateDisplayMode,
    () => 'relative',
  );
  const showShort = mode === 'short';

  const parsed = parseDateValue(value, dateOnly);
  if (!parsed) {
    if (fallback !== undefined) {
      return (
        <span className={className} style={style}>
          {fallback}
        </span>
      );
    }
    return null;
  }

  const shortText = formatShortDate(value, { dateOnly: parsed.isDateOnly });
  const relativeText = parsed.isDateOnly ? '' : formatRelativeTime(parsed.iso);
  const fullText = formatFullTimestamp(value, { dateOnly: parsed.isDateOnly });
  const initialText = defaultDisplay ?? (relativeText || shortText || fullText);
  const displayText = showShort ? shortText || fullText : initialText;

  const canToggle = Boolean(shortText && initialText && shortText !== initialText);
  const tooltip = canToggle
    ? defaultDisplay !== undefined
      ? `${fullText} (click to toggle)`
      : showShort
        ? `${fullText} (click for relative)`
        : `${fullText} (click for short date)`
    : fullText;

  const handleClick = (e: MouseEvent<HTMLButtonElement>) => {
    if (stopPropagation) {
      e.stopPropagation();
    }
    if (canToggle) {
      toggleDateDisplayMode();
    }
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (stopPropagation && (e.key === 'Enter' || e.key === ' ')) {
      e.stopPropagation();
    }
  };

  if (!canToggle) {
    return (
      <span
        className={`inline-flex items-center tabular-nums ${className}`.trim()}
        style={style}
        title={fullText}
      >
        {prefix && <span className="whitespace-pre shrink-0">{prefix}</span>}
        <time dateTime={parsed.iso} className="truncate">
          {displayText}
        </time>
        {suffix && <span className="whitespace-pre shrink-0">{suffix}</span>}
      </span>
    );
  }

  return (
    <button
      type="button"
      aria-pressed={showShort}
      title={tooltip}
      onClick={handleClick}
      onKeyDown={handleKeyDown}
      className={`border-0 bg-transparent p-0 m-0 inline-flex items-center text-left cursor-pointer tabular-nums rounded-[2px] hover:underline decoration-dotted underline-offset-2 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--ds-border-focused,#388bff)] ${className}`.trim()}
      style={style}
    >
      {prefix && <span className="whitespace-pre shrink-0">{prefix}</span>}
      <time dateTime={parsed.iso} className="truncate">
        {displayText}
      </time>
      {suffix && <span className="whitespace-pre shrink-0">{suffix}</span>}
    </button>
  );
}
