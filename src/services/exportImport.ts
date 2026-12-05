import { db, scheduleCloudSync } from '../db';
import type { ExportData } from '../types';
import { clearSyncRecordDeleted, markSyncRecordDeleted } from './syncMetadata';

const SCHEMA_VERSION = 1;

export async function exportAllData(): Promise<ExportData> {
  const [foodItems, foodLogs, waterLogs, profiles, weightEntries, reminders, exerciseLogs, dailyNotes] = await Promise.all([
    db.foodItems.toArray(),
    db.foodLogs.toArray(),
    db.waterLogs.toArray(),
    db.userProfile.toArray(),
    db.weightEntries.toArray(),
    db.reminderSettings.toArray(),
    db.exerciseLogs.toArray(),
    db.dailyNotes.toArray(),
  ]);

  return {
    schemaVersion: SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    foodItems,
    foodLogs,
    waterLogs,
    profile: profiles[0] ?? null,
    weightEntries,
    reminderSettings: reminders[0] ?? null,
    exerciseLogs,
    dailyNotes,
  };
}

export async function downloadJSON(data: ExportData): Promise<void> {
  const filename = `nutritrack-export-${new Date().toISOString().slice(0, 10)}.json`;
  const json = JSON.stringify(data, null, 2);

  // The iOS share sheet lets the user save the backup directly to iCloud Drive
  // using Files, without requiring the paid iCloud app entitlement.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const capacitor = (window as any).Capacitor;
  if (capacitor?.isNativePlatform?.()) {
    const [{ Filesystem, Directory, Encoding }, { Share }] = await Promise.all([
      import('@capacitor/filesystem'),
      import('@capacitor/share'),
    ]);
    const file = await Filesystem.writeFile({
      path: filename,
      data: json,
      directory: Directory.Cache,
      encoding: Encoding.UTF8,
    });
    await Share.share({
      title: 'NutriTrack data backup',
      text: 'Choose Save to Files, then select iCloud Drive.',
      url: file.uri,
      dialogTitle: 'Save NutriTrack backup',
    });
    return;
  }

  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function validateImportData(data: unknown): data is ExportData {
  if (!data || typeof data !== 'object') return false;
  const d = data as Record<string, unknown>;
  if (typeof d.schemaVersion !== 'number') return false;
  if (!Array.isArray(d.foodItems)) return false;
  if (!Array.isArray(d.foodLogs)) return false;
  if (!Array.isArray(d.waterLogs)) return false;
  if (!Array.isArray(d.weightEntries)) return false;
  return true;
}

export async function importData(data: ExportData): Promise<void> {
  const importTime = new Date().toISOString();
  const [oldFoodItems, oldFoodLogs, oldWaterLogs, oldWeightEntries] = await Promise.all([
    db.foodItems.toArray(), db.foodLogs.toArray(), db.waterLogs.toArray(), db.weightEntries.toArray(),
  ]);
  for (const item of oldFoodItems) if (item.id !== undefined) markSyncRecordDeleted('foodItems', item.id);
  for (const entry of oldFoodLogs) if (entry.id !== undefined) markSyncRecordDeleted('foodLogs', entry.id);
  for (const entry of oldWaterLogs) if (entry.id !== undefined) markSyncRecordDeleted('waterLogs', entry.id);
  for (const entry of oldWeightEntries) if (entry.id !== undefined) markSyncRecordDeleted('weightEntries', entry.id);

  await db.transaction('rw', [db.foodItems, db.foodLogs, db.waterLogs, db.userProfile, db.weightEntries, db.reminderSettings, db.exerciseLogs, db.dailyNotes], async () => {
    // Clear existing data
    await db.foodItems.clear();
    await db.foodLogs.clear();
    await db.waterLogs.clear();
    await db.userProfile.clear();
    await db.weightEntries.clear();
    await db.reminderSettings.clear();
    await db.exerciseLogs.clear();
    await db.dailyNotes.clear();

    // Import all data
    if (data.foodItems.length > 0) await db.foodItems.bulkPut(data.foodItems.map(i => ({ ...i, updatedAt: importTime })));
    if (data.foodLogs.length > 0) await db.foodLogs.bulkPut(data.foodLogs.map(i => ({ ...i, updatedAt: importTime })));
    if (data.waterLogs.length > 0) await db.waterLogs.bulkPut(data.waterLogs.map(i => ({ ...i, updatedAt: importTime })));
    if (data.weightEntries.length > 0) await db.weightEntries.bulkPut(data.weightEntries);
    if (data.exerciseLogs?.length) await db.exerciseLogs.bulkPut(data.exerciseLogs);
    if (data.dailyNotes?.length) await db.dailyNotes.bulkPut(data.dailyNotes);
    if (data.profile) {
      await db.userProfile.put({ ...data.profile, updatedAt: importTime });
    }
    if (data.reminderSettings) {
      await db.reminderSettings.put(data.reminderSettings);
    }
  });
  for (const item of data.foodItems) if (item.id !== undefined) clearSyncRecordDeleted('foodItems', item.id);
  for (const entry of data.foodLogs) if (entry.id !== undefined) clearSyncRecordDeleted('foodLogs', entry.id);
  for (const entry of data.waterLogs) if (entry.id !== undefined) clearSyncRecordDeleted('waterLogs', entry.id);
  for (const entry of data.weightEntries) if (entry.id !== undefined) clearSyncRecordDeleted('weightEntries', entry.id);
  scheduleCloudSync();
}
