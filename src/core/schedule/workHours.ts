import type { WorkHoursConfig } from '../storage/schema.ts';

function parseTimeToMinutes(time: string): number | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec(time.trim());
  if (!match) {
    return null;
  }
  const hours = Number.parseInt(match[1], 10);
  const minutes = Number.parseInt(match[2], 10);
  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) {
    return null;
  }
  return hours * 60 + minutes;
}

/**
 * Evaluates whether `now` (in local time) falls within the configured work-hours window.
 * When work hours are disabled, always returns `true`.
 * Gracefully handles overnight ranges (e.g., 22:00 to 06:00).
 */
export function isWithinWorkHours(config: WorkHoursConfig, now: Date = new Date()): boolean {
  if (!config.enabled) {
    return true;
  }

  const startMinutes = parseTimeToMinutes(config.startTime);
  const endMinutes = parseTimeToMinutes(config.endTime);
  if (startMinutes === null || endMinutes === null) {
    return true;
  }

  const day = now.getDay();
  const currentMinutes = now.getHours() * 60 + now.getMinutes();

  // Identical start & end => active all day on selected days
  if (startMinutes === endMinutes) {
    return config.days.includes(day);
  }

  // Standard daytime window (e.g., 09:00 - 18:00)
  if (startMinutes < endMinutes) {
    return config.days.includes(day) && currentMinutes >= startMinutes && currentMinutes < endMinutes;
  }

  // Overnight window (e.g., 22:00 - 06:00)
  if (currentMinutes >= startMinutes) {
    return config.days.includes(day);
  }
  if (currentMinutes < endMinutes) {
    const previousDay = (day + 6) % 7;
    return config.days.includes(previousDay);
  }

  return false;
}
