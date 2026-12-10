import type { WaterLogEntry } from '../types';

export const SDM_METRICS = ['S', 'D', 'M'] as const;
export type SdmMetric = typeof SDM_METRICS[number];

export function sdmRestartNote(metric: SdmMetric): string {
  return `SDM:restart:${metric}`;
}

export function isSdmRestart(entry: WaterLogEntry): boolean {
  return entry.amountMl === 0 && SDM_METRICS.some(metric => entry.notes === sdmRestartNote(metric));
}

// Compare calendar dates in UTC so a daylight saving change still counts as one day.
function daysBetween(start: string, end: string): number {
  return (Date.parse(end) - Date.parse(start)) / 86_400_000;
}

export function getSdmStreak(logs: WaterLogEntry[], metric: SdmMetric, today: string) {
  const restartDays = new Set<string>();
  const loggedDays = new Set<string>();

  for (const log of logs) {
    if (log.dateKey > today || log.amountMl !== 0) continue;
    if (log.notes === sdmRestartNote(metric)) restartDays.add(log.dateKey);
    if (log.notes === `SDM:${metric}`) loggedDays.add(log.dateKey);
  }

  const [startedOn] = [...restartDays].sort();
  if (!startedOn) return { startedOn: null, current: 0, best: 0, restartDays, loggedDays };

  let lastRestart = startedOn;
  let best = 0;
  const interruptions = new Set([...restartDays, ...loggedDays]);
  for (const day of [...interruptions].sort()) {
    if (day <= startedOn) continue;
    best = Math.max(best, daysBetween(lastRestart, day));
    lastRestart = day;
  }

  const current = daysBetween(lastRestart, today);
  return { startedOn, current, best: Math.max(best, current), restartDays, loggedDays };
}

export type SdmStreak = ReturnType<typeof getSdmStreak>;
