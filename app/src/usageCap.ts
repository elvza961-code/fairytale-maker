/**
 * Nightly story limit set by a grown-up. A "night" runs from 12:00 to 12:00 local
 * time, so a story at 19:00 and another at 01:00 count towards the same night.
 * Deleting stories does not give stories back: we keep a small log of creation times.
 */
export const LIMIT_OPTIONS = [1, 2, 3, 0] as const; // 0 = no limit
export type NightlyLimit = (typeof LIMIT_OPTIONS)[number];

export function nightStart(now: Date): Date {
  const d = new Date(now);
  d.setHours(12, 0, 0, 0);
  if (now.getTime() < d.getTime()) d.setDate(d.getDate() - 1);
  return d;
}

export function storiesTonight(log: readonly string[], now: Date = new Date()): number {
  const start = nightStart(now).getTime();
  return log.filter((t) => {
    const ms = Date.parse(t);
    return Number.isFinite(ms) && ms >= start && ms <= now.getTime() + 60_000;
  }).length;
}

export function limitReached(log: readonly string[], limit: number, now: Date = new Date()): boolean {
  return limit > 0 && storiesTonight(log, now) >= limit;
}

/** Adds a creation time and forgets anything older than two days. */
export function recordStory(log: readonly string[], now: Date = new Date()): string[] {
  const keepFrom = now.getTime() - 2 * 24 * 3600_000;
  return [...log.filter((t) => Date.parse(t) >= keepFrom), now.toISOString()];
}
