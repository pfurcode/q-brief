import { describe, expect, it } from 'vitest';
import { isWithinWorkHours } from '../schedule/workHours.ts';
import type { WorkHoursConfig } from '../storage/schema.ts';

function makeLocalDate(dayOfWeek: number, hours: number, minutes: number): Date {
  // 2026-01-04 is a Sunday (day 0)
  const date = new Date(2026, 0, 4 + dayOfWeek, hours, minutes, 0, 0);
  expect(date.getDay()).toBe(dayOfWeek);
  return date;
}

const WEEKDAY_9_TO_18: WorkHoursConfig = {
  enabled: true,
  days: [1, 2, 3, 4, 5],
  startTime: '09:00',
  endTime: '18:00',
  offHoursBadge: 'hide',
};

describe('isWithinWorkHours', () => {
  it('always returns true when work hours are disabled', () => {
    const disabled: WorkHoursConfig = { ...WEEKDAY_9_TO_18, enabled: false };
    expect(isWithinWorkHours(disabled, makeLocalDate(0, 3, 0))).toBe(true);
    expect(isWithinWorkHours(disabled, makeLocalDate(6, 23, 59))).toBe(true);
  });

  it('returns true inside standard daytime work hours on an active weekday', () => {
    expect(isWithinWorkHours(WEEKDAY_9_TO_18, makeLocalDate(1, 9, 0))).toBe(true);
    expect(isWithinWorkHours(WEEKDAY_9_TO_18, makeLocalDate(3, 13, 30))).toBe(true);
    expect(isWithinWorkHours(WEEKDAY_9_TO_18, makeLocalDate(5, 17, 59))).toBe(true);
  });

  it('returns false outside daytime hours or on excluded days', () => {
    expect(isWithinWorkHours(WEEKDAY_9_TO_18, makeLocalDate(1, 8, 59))).toBe(false);
    expect(isWithinWorkHours(WEEKDAY_9_TO_18, makeLocalDate(1, 18, 0))).toBe(false);
    expect(isWithinWorkHours(WEEKDAY_9_TO_18, makeLocalDate(6, 12, 0))).toBe(false);
    expect(isWithinWorkHours(WEEKDAY_9_TO_18, makeLocalDate(0, 10, 0))).toBe(false);
  });

  it('handles overnight shifts gracefully across midnight', () => {
    const overnight: WorkHoursConfig = {
      enabled: true,
      days: [1, 2, 3, 4, 5], // Mon–Fri nights: 22:00 -> 06:00 next morning
      startTime: '22:00',
      endTime: '06:00',
      offHoursBadge: 'dim',
    };

    // Monday 22:00 starts the Mon night shift
    expect(isWithinWorkHours(overnight, makeLocalDate(1, 22, 0))).toBe(true);
    // Tuesday 03:00 is still part of Monday night's shift
    expect(isWithinWorkHours(overnight, makeLocalDate(2, 3, 0))).toBe(true);
    // Saturday 05:59 is still part of Friday night's shift
    expect(isWithinWorkHours(overnight, makeLocalDate(6, 5, 59))).toBe(true);
    // Saturday 06:00 ends Friday night's shift
    expect(isWithinWorkHours(overnight, makeLocalDate(6, 6, 0))).toBe(false);
    // Saturday 23:00 is not an active shift start day
    expect(isWithinWorkHours(overnight, makeLocalDate(6, 23, 0))).toBe(false);
    // Monday 03:00 is after Sunday night (inactive) -> false
    expect(isWithinWorkHours(overnight, makeLocalDate(1, 3, 0))).toBe(false);
    // Tuesday 14:00 is daytime off-hours -> false
    expect(isWithinWorkHours(overnight, makeLocalDate(2, 14, 0))).toBe(false);
  });

  it('treats identical start and end times as active all day on configured days', () => {
    const allDay: WorkHoursConfig = {
      enabled: true,
      days: [1],
      startTime: '00:00',
      endTime: '00:00',
      offHoursBadge: 'hide',
    };
    expect(isWithinWorkHours(allDay, makeLocalDate(1, 0, 0))).toBe(true);
    expect(isWithinWorkHours(allDay, makeLocalDate(1, 23, 59))).toBe(true);
    expect(isWithinWorkHours(allDay, makeLocalDate(2, 12, 0))).toBe(false);
  });
});
