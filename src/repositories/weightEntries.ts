import { db, scheduleCloudSync } from '../db';
import type { WeightEntry } from '../types';
import { createRecordId } from '../services/recordIds';
import { markSyncRecordDeleted } from '../services/syncMetadata';
import { isDateEditable } from '../utils/calculations';

export async function getAllWeightEntries(): Promise<WeightEntry[]> {
  return db.weightEntries.orderBy('dateKey').toArray();
}

export async function addWeightEntry(entry: Omit<WeightEntry, 'id'>): Promise<number> {
  const existing = await db.weightEntries.where('dateKey').equals(entry.dateKey).first();
  if (existing && !isDateEditable(entry.dateKey)) throw new Error('Weight entries older than 7 days are read-only. Update your current weight in Profile instead.');
  const id = existing?.id ?? await db.weightEntries.add({ ...entry, id: createRecordId() } as WeightEntry);
  if (existing?.id) await db.weightEntries.update(existing.id, { ...entry, loggedAt: entry.loggedAt });
  scheduleCloudSync();
  void import('../services/notifications').then(({ rescheduleReminders }) => rescheduleReminders()).catch(() => undefined);
  return id;
}

export async function deleteWeightEntry(id: number): Promise<void> {
  const existing = await db.weightEntries.get(id);
  if (existing && !isDateEditable(existing.dateKey)) throw new Error('Weight entries older than 7 days are read-only. Update your current weight in Profile instead.');
  await db.weightEntries.delete(id);
  markSyncRecordDeleted('weightEntries', id);
  scheduleCloudSync();
  void import('../services/notifications').then(({ rescheduleReminders }) => rescheduleReminders()).catch(() => undefined);
}

export async function getWeightEntriesByRange(startKey: string, endKey: string): Promise<WeightEntry[]> {
  return db.weightEntries.where('dateKey').between(startKey, endKey, true, true).toArray();
}
