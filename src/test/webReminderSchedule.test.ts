import { describe, expect, it } from 'vitest';
import { getDueReminders } from '../../supabase/functions/send-web-reminders/schedule';
import type { Reminder } from '../types';

describe('Web Push reminder schedule', () => {
  const daily: Reminder = { time: '09:00', enabled: true, label: 'Daily' };

  it('uses the device time zone and skips disabled reminders', () => {
    const now = new Date('2026-10-03T03:30:00Z');
    const reminders = [daily, { ...daily, enabled: false, label: 'Off' }];
    expect(getDueReminders(now, 'Asia/Kolkata', reminders, null)).toEqual({
      localMinute: '2026-10-03T09:00', labels: ['Daily'],
    });
    expect(getDueReminders(now, 'UTC', reminders, null).labels).toEqual([]);
  });

  it('honors the configured recurrence and uses the last day of a short month', () => {
    const reminders: Reminder[] = [
      { ...daily, frequency: 'weekly', dayOfWeek: 2, label: 'Tuesday' },
      { ...daily, frequency: 'weekly', dayOfWeek: 1, label: 'Monday' },
      { ...daily, frequency: 'monthly', dayOfMonth: 31, label: 'Month end' },
      { ...daily, frequency: 'quarterly', dayOfMonth: 31, label: 'Quarterly' },
      { ...daily, frequency: 'six-month', dayOfMonth: 31, label: 'Six-month' },
      { ...daily, frequency: 'yearly', month: 4, dayOfMonth: 31, label: 'Annual' },
    ];
    expect(getDueReminders(new Date('2024-04-30T09:00:00Z'), 'UTC', reminders, null).labels)
      .toEqual(['Tuesday', 'Month end', 'Quarterly', 'Annual']);
    expect(getDueReminders(new Date('2024-07-31T09:00:00Z'), 'UTC', reminders, null).labels)
      .toEqual(['Month end', 'Quarterly', 'Six-month']);
  });

  it('produces one delivery key across a repeated daylight saving hour', () => {
    const early = getDueReminders(new Date('2026-11-01T05:30:00Z'), 'America/New_York', null, null);
    const late = getDueReminders(new Date('2026-11-01T06:30:00Z'), 'America/New_York', null, null);
    expect(early.localMinute).toBe('2026-11-01T01:30');
    expect(late.localMinute).toBe(early.localMinute);
  });

  it('includes important dates at 11:15 local time from seven days before through the due date', () => {
    const dates = [
      { item: 'Service', nextOn: '2026-10-10', lastDone: '' },
      { item: 'Outside window', nextOn: '2026-10-11', lastDone: '' },
    ];
    expect(getDueReminders(new Date('2026-10-03T05:45:00Z'), 'Asia/Kolkata', null, dates).labels)
      .toEqual(['Service (2026-10-10)']);
    expect(getDueReminders(new Date('2026-10-10T05:45:00Z'), 'Asia/Kolkata', null, dates.slice(0, 1)).labels)
      .toEqual(['Service (2026-10-10)']);
    expect(getDueReminders(new Date('2026-10-11T05:45:00Z'), 'Asia/Kolkata', null, dates.slice(0, 1)).labels).toEqual([]);
    expect(getDueReminders(new Date('2026-10-03T05:20:00Z'), 'Asia/Kolkata', null, dates).labels).toEqual([]);
  });
});
