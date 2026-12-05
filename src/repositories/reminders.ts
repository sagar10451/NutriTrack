import { db, scheduleCloudSync } from '../db';
import type { ReminderSettings } from '../types';

export async function getReminderSettings(): Promise<ReminderSettings | undefined> {
  return db.reminderSettings.toCollection().first();
}

export async function updateReminderSettings(updates: Partial<ReminderSettings>): Promise<void> {
  await db.transaction('rw', db.reminderSettings, async () => {
    const settings = await db.reminderSettings.toCollection().first();
    if (settings?.id) {
      await db.reminderSettings.update(settings.id, updates);
    } else {
      // The profile screen can load before first-run seeding has finished.
      await db.reminderSettings.add({
        enabled: false,
        reminders: [
          { time: '10:00', enabled: true, label: 'Morning reminder' },
          { time: '14:00', enabled: true, label: 'Afternoon reminder' },
          { time: '21:00', enabled: true, label: 'Evening reminder' },
        ],
        lastNotificationDate: null,
        lastNotificationTime: null,
        ...updates,
      });
    }
  });
  scheduleCloudSync();
}
