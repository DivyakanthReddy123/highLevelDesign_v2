/** Date helpers. Pure functions; all "day" values are local calendar days (YYYY-MM-DD). */

export const MINUTE_MS = 60_000;
export const DAY_MS = 86_400_000;

/** Local calendar day key, e.g. "2026-12-02". */
export function dayKey(date = new Date()) {
  const d = new Date(date);
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${month}-${day}`;
}

/**
 * Consecutive active days ending today. If today has no activity yet,
 * the streak is still alive when yesterday was active.
 */
export function computeStreak(activeDays = [], today = new Date()) {
  const days = new Set(activeDays);
  const cursor = new Date(today);
  if (!days.has(dayKey(cursor))) {
    cursor.setDate(cursor.getDate() - 1);
    if (!days.has(dayKey(cursor))) return 0;
  }
  let streak = 0;
  while (days.has(dayKey(cursor))) {
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}

/** Human label for an interval expressed in days (fractions allowed): "10 min", "1 day", "3 wk". */
export function formatInterval(days) {
  const minutes = Math.round(days * 1440);
  if (minutes < 60) return `${Math.max(1, minutes)} min`;
  if (minutes < 1440) return `${Math.round(minutes / 60)} h`;
  const whole = Math.round(days);
  if (whole < 14) return `${whole} day${whole === 1 ? '' : 's'}`;
  if (whole < 60) return `${Math.round(whole / 7)} wk`;
  return `${Math.round(whole / 30)} mo`;
}

/** Relative label for a due date: "due now", "today", "tomorrow", "in 5 days". */
export function formatDue(iso, now = new Date()) {
  if (!iso) return 'not scheduled';
  const due = new Date(iso);
  if (due.getTime() <= now.getTime()) return 'due now';
  const diffDays = Math.round((new Date(dayKey(due)) - new Date(dayKey(now))) / DAY_MS);
  if (diffDays <= 0) return 'later today';
  if (diffDays === 1) return 'tomorrow';
  return `in ${diffDays} days`;
}
