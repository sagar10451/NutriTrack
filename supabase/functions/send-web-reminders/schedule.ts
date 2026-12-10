import type { ImportantDateEntry, Reminder } from '../../../src/types/index.ts';
import { getImportantDatesDue, IMPORTANT_DATE_REMINDER_TIME } from '../../../src/utils/importantDates.ts';

const weekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function getDueReminders(
  instant: Date,
  timeZone: string,
  reminders: Reminder[] | null,
  importantDates: ImportantDateEntry[] | null,
) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
    weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(instant);
  const local = Object.fromEntries(parts.map(part => [part.type, part.value]));
  const date = `${local.year}-${local.month}-${local.day}`;
  const time = `${local.hour}:${local.minute}`;
  const month = Number(local.month);
  const lastDay = new Date(Date.UTC(Number(local.year), month, 0)).getUTCDate();

  const labels: string[] = [];
  for (const reminder of Array.isArray(reminders) ? reminders : []) {
    if (!reminder?.enabled || reminder.time !== time) continue;
    const frequency = reminder.frequency ?? 'daily';
    if (frequency === 'weekly' && weekdays[reminder.dayOfWeek ?? 1] !== local.weekday) continue;
    if (frequency !== 'daily' && frequency !== 'weekly') {
      if (Math.min(reminder.dayOfMonth ?? 1, lastDay) !== Number(local.day)) continue;
      if (frequency === 'yearly' && (reminder.month ?? 1) !== month) continue;
      if (frequency === 'quarterly' && (month - 1) % 3 !== 0) continue;
      if (frequency === 'six-month' && (month - 1) % 6 !== 0) continue;
    }
    labels.push(typeof reminder.label === 'string' && reminder.label.trim() ? reminder.label.trim() : 'Scheduled reminder');
  }

  if (time === IMPORTANT_DATE_REMINDER_TIME) {
    for (const entry of getImportantDatesDue(importantDates, date)) {
      labels.push(`${entry.item} (${entry.nextOn})`);
    }
  }

  return { localMinute: `${date}T${time}`, labels };
}
