const DATE_ONLY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const DATE_DISPLAY_MODE_KEY = 'qbrief.dateDisplayMode';

export type DateDisplayMode = 'relative' | 'short';

const modeListeners = new Set<() => void>();
let dateDisplayMode: DateDisplayMode = readStoredDateDisplayMode();
let storageListenerBound = false;

function readStoredDateDisplayMode(): DateDisplayMode {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage.getItem(DATE_DISPLAY_MODE_KEY) === 'short' ? 'short' : 'relative';
    }
  } catch {
    // ignore storage access errors
  }
  return 'relative';
}

function notifyDateDisplayModeListeners(): void {
  for (const listener of modeListeners) {
    listener();
  }
}

export function getDateDisplayMode(): DateDisplayMode {
  return dateDisplayMode;
}

export function setDateDisplayMode(mode: DateDisplayMode): void {
  if (dateDisplayMode === mode) return;
  dateDisplayMode = mode;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(DATE_DISPLAY_MODE_KEY, mode);
    }
  } catch {
    // ignore storage access errors
  }
  notifyDateDisplayModeListeners();
}

export function toggleDateDisplayMode(): DateDisplayMode {
  const next: DateDisplayMode = dateDisplayMode === 'short' ? 'relative' : 'short';
  setDateDisplayMode(next);
  return next;
}

export function subscribeDateDisplayMode(listener: () => void): () => void {
  if (!storageListenerBound && typeof window !== 'undefined') {
    storageListenerBound = true;
    window.addEventListener('storage', (event) => {
      if (event.key !== DATE_DISPLAY_MODE_KEY) return;
      const next: DateDisplayMode = event.newValue === 'short' ? 'short' : 'relative';
      if (dateDisplayMode !== next) {
        dateDisplayMode = next;
        notifyDateDisplayModeListeners();
      }
    });
  }
  modeListeners.add(listener);
  return () => {
    modeListeners.delete(listener);
  };
}

export interface ParsedDateValue {
  date: Date;
  isDateOnly: boolean;
  iso: string;
}

export function parseDateValue(
  value?: string | number | null,
  dateOnly?: boolean,
): ParsedDateValue | null {
  if (value === null || value === undefined || value === '') return null;

  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return null;
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return null;
    return { date: d, isDateOnly: Boolean(dateOnly), iso: d.toISOString() };
  }

  const trimmed = value.trim();
  if (!trimmed) return null;

  const dateOnlyMatch = DATE_ONLY_RE.exec(trimmed);
  if (dateOnlyMatch) {
    const year = Number(dateOnlyMatch[1]);
    const month = Number(dateOnlyMatch[2]);
    const day = Number(dateOnlyMatch[3]);
    const d = new Date(year, month - 1, day);
    if (
      Number.isNaN(d.getTime()) ||
      d.getFullYear() !== year ||
      d.getMonth() !== month - 1 ||
      d.getDate() !== day
    ) {
      return null;
    }
    return { date: d, isDateOnly: true, iso: trimmed };
  }

  const parsed = Date.parse(trimmed);
  if (Number.isNaN(parsed)) return null;
  const d = new Date(parsed);
  return { date: d, isDateOnly: Boolean(dateOnly), iso: d.toISOString() };
}

export function formatRelativeTime(isoDate: string, now?: number): string {
  const timestamp = Date.parse(isoDate);
  if (Number.isNaN(timestamp)) {
    return '';
  }
  const diffSeconds = Math.max(0, Math.floor(((now ?? Date.now()) - timestamp) / 1000));
  if (diffSeconds < 60) {
    return 'just now';
  }
  const diffMinutes = Math.floor(diffSeconds / 60);
  if (diffMinutes < 60) {
    return `${diffMinutes}m ago`;
  }
  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours < 24) {
    return `${diffHours}h ago`;
  }
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 30) {
    return `${diffDays}d ago`;
  }
  const diffMonths = Math.floor(diffDays / 30);
  if (diffMonths < 12) {
    return `${diffMonths}mo ago`;
  }
  const diffYears = Math.floor(diffMonths / 12);
  return `${diffYears}y ago`;
}

const formatterCache = new Map<string, Intl.DateTimeFormat>();

function getCachedFormatter(
  locale: string | undefined,
  key: string,
  options: Intl.DateTimeFormatOptions,
): Intl.DateTimeFormat {
  const cacheKey = `${locale ?? ''}|${key}`;
  let fmt = formatterCache.get(cacheKey);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat(locale, options);
    formatterCache.set(cacheKey, fmt);
  }
  return fmt;
}

/**
 * Formats a date or ISO timestamp into a compact, locale-aware short string
 * (e.g. "Dec 13, 2:30 PM" in the current year, "Apr 2, 2025, 2:30 PM" in other years,
 * or "Dec 13" / "Apr 2, 2025" for date-only values).
 */
export function formatShortDate(
  value?: string | number | null,
  options?: { dateOnly?: boolean; now?: number; locale?: string },
): string {
  const parsed = parseDateValue(value, options?.dateOnly);
  if (!parsed) return '';

  const nowDate = new Date(options?.now ?? Date.now());
  const sameYear = parsed.date.getFullYear() === nowDate.getFullYear();

  const fmtKey = `${parsed.isDateOnly ? 'd' : 'dt'}:${sameYear ? 'sy' : 'oy'}`;
  const fmtOptions: Intl.DateTimeFormatOptions = parsed.isDateOnly
    ? {
        month: 'short',
        day: 'numeric',
        ...(sameYear ? {} : { year: 'numeric' }),
      }
    : {
        month: 'short',
        day: 'numeric',
        ...(sameYear ? {} : { year: 'numeric' }),
        hour: 'numeric',
        minute: '2-digit',
      };

  return getCachedFormatter(options?.locale, fmtKey, fmtOptions).format(parsed.date);
}

/**
 * Formats a date or ISO timestamp as a full locale string for tooltips/fallbacks.
 */
export function formatFullTimestamp(
  value?: string | number | null,
  options?: { dateOnly?: boolean; locale?: string },
): string {
  const parsed = parseDateValue(value, options?.dateOnly);
  if (!parsed) return '-';
  if (parsed.isDateOnly) {
    return getCachedFormatter(options?.locale, 'full:d', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    }).format(parsed.date);
  }
  return getCachedFormatter(options?.locale, 'full:dt', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(parsed.date);
}
