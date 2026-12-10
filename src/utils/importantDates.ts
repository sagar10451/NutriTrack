import type { ImportantDateEntry } from '../types/index.ts';

export const IMPORTANT_DATE_REMINDER_TIME = '11:15';
const noticeDays = 7;

function shiftDate(date: string, days: number): string {
  return new Date(Date.parse(date) + days * 86_400_000).toISOString().slice(0, 10);
}

export function getImportantDatesDue(entries: ImportantDateEntry[] | null | undefined, date: string): ImportantDateEntry[] {
  if (!Array.isArray(entries)) return [];
  const cutoff = shiftDate(date, noticeDays);
  return entries.filter(entry => entry?.item && entry.nextOn >= date && entry.nextOn <= cutoff);
}

export function getImportantDateNotifications(entries: ImportantDateEntry[] | null | undefined, now: Date) {
  if (!Array.isArray(entries)) return [];
  const dates = new Set<string>();
  for (const entry of entries) {
    if (!entry?.nextOn || !Number.isFinite(Date.parse(entry.nextOn))) continue;
    for (let offset = 0; offset <= noticeDays; offset++) dates.add(shiftDate(entry.nextOn, -offset));
  }
  return [...dates].sort().flatMap(day => {
    const date = new Date(`${day}T${IMPORTANT_DATE_REMINDER_TIME}:00`);
    return date > now ? [{ date, dueItems: getImportantDatesDue(entries, day) }] : [];
  });
}
