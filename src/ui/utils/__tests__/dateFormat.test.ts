import { describe, expect, it, vi } from 'vitest';
import {
  formatFullTimestamp,
  formatRelativeTime,
  formatShortDate,
  getDateDisplayMode,
  parseDateValue,
  setDateDisplayMode,
  subscribeDateDisplayMode,
  toggleDateDisplayMode,
} from '../dateFormat.ts';

describe('dateFormat utilities', () => {
  const NOW = new Date(2026, 11, 13, 22, 0, 0).getTime(); // Dec 13, 2026 22:00 local

  it('formats relative time accurately across units', () => {
    expect(formatRelativeTime(new Date(NOW - 30_000).toISOString(), NOW)).toBe('just now');
    expect(formatRelativeTime(new Date(NOW - 5 * 60_000).toISOString(), NOW)).toBe('5m ago');
    expect(formatRelativeTime(new Date(NOW - 3 * 3_600_000).toISOString(), NOW)).toBe('3h ago');
    expect(formatRelativeTime(new Date(NOW - 4 * 86_400_000).toISOString(), NOW)).toBe('4d ago');
    expect(formatRelativeTime(new Date(NOW - 65 * 86_400_000).toISOString(), NOW)).toBe('2mo ago');
    expect(formatRelativeTime(new Date(NOW - 400 * 86_400_000).toISOString(), NOW)).toBe('1y ago');
    expect(formatRelativeTime('not-a-date', NOW)).toBe('');
  });

  it('formats short timestamps omitting the current year and including other years', () => {
    const sameYearTs = new Date(2026, 11, 13, 14, 30, 0).toISOString();
    const prevYearTs = new Date(2025, 3, 2, 9, 5, 0).toISOString();

    const sameYearShort = formatShortDate(sameYearTs, { now: NOW, locale: 'en-US' });
    expect(sameYearShort).toContain('Dec 13');
    expect(sameYearShort).not.toContain('2026');
    expect(sameYearShort).toMatch(/2:30\s*PM/);

    const prevYearShort = formatShortDate(prevYearTs, { now: NOW, locale: 'en-US' });
    expect(prevYearShort).toContain('Apr 2');
    expect(prevYearShort).toContain('2025');
    expect(prevYearShort).toMatch(/9:05\s*AM/);
  });

  it('parses YYYY-MM-DD as a local calendar date without timezone day-drift', () => {
    const parsed = parseDateValue('2026-07-04');
    expect(parsed?.isDateOnly).toBe(true);
    expect(parsed?.date.getFullYear()).toBe(2026);
    expect(parsed?.date.getMonth()).toBe(6);
    expect(parsed?.date.getDate()).toBe(4);

    expect(formatShortDate('2026-07-04', { now: NOW, locale: 'en-US' })).toBe('Jul 4');
    expect(formatShortDate('2025-07-04', { now: NOW, locale: 'en-US' })).toBe('Jul 4, 2025');
    expect(formatFullTimestamp('2026-07-04', { locale: 'en-US' })).toBe('July 4, 2026');
  });

  it('rejects impossible calendar dates and invalid inputs gracefully', () => {
    expect(parseDateValue('2026-02-30')).toBeNull();
    expect(parseDateValue('')).toBeNull();
    expect(parseDateValue(null)).toBeNull();
    expect(parseDateValue(Number.NaN)).toBeNull();
    expect(formatShortDate('invalid', { now: NOW })).toBe('');
    expect(formatFullTimestamp('invalid')).toBe('-');
  });

  it('toggles global date display mode and notifies subscribers', () => {
    setDateDisplayMode('relative');
    const listener = vi.fn();
    const unsubscribe = subscribeDateDisplayMode(listener);

    expect(getDateDisplayMode()).toBe('relative');
    expect(toggleDateDisplayMode()).toBe('short');
    expect(getDateDisplayMode()).toBe('short');
    expect(listener).toHaveBeenCalledTimes(1);

    expect(toggleDateDisplayMode()).toBe('relative');
    expect(getDateDisplayMode()).toBe('relative');
    expect(listener).toHaveBeenCalledTimes(2);

    unsubscribe();
    toggleDateDisplayMode();
    expect(listener).toHaveBeenCalledTimes(2);

    setDateDisplayMode('relative');
  });
});
