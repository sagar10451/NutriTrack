import { db, scheduleCloudSync } from '../db';
import type { WaterLogEntry } from '../types';
import { markSyncRecordDeleted } from '../services/syncMetadata';
import { formatDateKey, isDateEditable } from '../utils/calculations';
import { isSdmRestart, sdmRestartNote, type SdmMetric } from '../utils/sdmStreaks';
import { createRecordId } from '../services/recordIds';

export async function getWaterLogsByDate(dateKey: string): Promise<WaterLogEntry[]> {
  return db.waterLogs.where('dateKey').equals(dateKey).and(entry => !isSdmRestart(entry)).toArray();
}

export async function getWaterLogsByDateRange(startKey: string, endKey: string): Promise<WaterLogEntry[]> {
  return db.waterLogs.where('dateKey').between(startKey, endKey, true, true).and(entry => !isSdmRestart(entry)).toArray();
}

export async function addWaterLog(entry: Omit<WaterLogEntry, 'id'>): Promise<number> {
  if (!isDateEditable(entry.dateKey)) throw new Error('Logs older than 7 days are read-only.');
  const id = await db.waterLogs.add({ ...entry, id: createRecordId() } as WaterLogEntry);
  scheduleCloudSync();
  return id;
}

export async function updateWaterLog(id: number, updates: Partial<WaterLogEntry>): Promise<void> {
  const existing = await db.waterLogs.get(id);
  if (existing && !isDateEditable(existing.dateKey)) throw new Error('Logs older than 7 days are read-only.');
  await db.waterLogs.update(id, { ...updates, updatedAt: new Date().toISOString() });
  scheduleCloudSync();
}

export async function deleteWaterLog(id: number): Promise<void> {
  const existing = await db.waterLogs.get(id);
  if (existing && !isDateEditable(existing.dateKey)) throw new Error('Logs older than 7 days are read-only.');
  await db.waterLogs.delete(id);
  markSyncRecordDeleted('waterLogs', id);
  scheduleCloudSync();
}

export async function getAllWaterLogs(): Promise<WaterLogEntry[]> {
  return db.waterLogs.filter(entry => !isSdmRestart(entry)).toArray();
}

export async function getSdmTrackingLogs(): Promise<WaterLogEntry[]> {
  return db.waterLogs.filter(entry => entry.amountMl === 0 && entry.notes?.startsWith('SDM:') === true).toArray();
}

export async function restartSdmStreak(metric: SdmMetric): Promise<void> {
  const now = new Date();
  await addWaterLog({
    amountMl: 0,
    dateKey: formatDateKey(now),
    loggedAt: now.toISOString(),
    notes: sdmRestartNote(metric),
  });
}
