import { db, scheduleCloudSync } from '../db';
import type { FoodLogEntry } from '../types';
import { markSyncRecordDeleted } from '../services/syncMetadata';
import { isDateEditable } from '../utils/calculations';
import { createRecordId } from '../services/recordIds';

export async function getFoodLogsByDate(dateKey: string): Promise<FoodLogEntry[]> {
  return db.foodLogs.where('dateKey').equals(dateKey).toArray();
}

export async function getFoodLogsByDateRange(startKey: string, endKey: string): Promise<FoodLogEntry[]> {
  return db.foodLogs.where('dateKey').between(startKey, endKey, true, true).toArray();
}

export async function addFoodLog(entry: Omit<FoodLogEntry, 'id'>): Promise<number> {
  if (!isDateEditable(entry.dateKey)) throw new Error('Logs older than 7 days are read-only.');
  const id = await db.foodLogs.add({ ...entry, id: createRecordId() } as FoodLogEntry);
  scheduleCloudSync();
  return id;
}

export async function updateFoodLog(id: number, updates: Partial<FoodLogEntry>): Promise<void> {
  const existing = await db.foodLogs.get(id);
  if (existing && !isDateEditable(existing.dateKey)) throw new Error('Logs older than 7 days are read-only.');
  await db.foodLogs.update(id, { ...updates, updatedAt: new Date().toISOString() });
  scheduleCloudSync();
}

export async function deleteFoodLog(id: number): Promise<void> {
  const existing = await db.foodLogs.get(id);
  if (existing && !isDateEditable(existing.dateKey)) throw new Error('Logs older than 7 days are read-only.');
  await db.foodLogs.delete(id);
  markSyncRecordDeleted('foodLogs', id);
  scheduleCloudSync();
}

export async function getAllFoodLogs(): Promise<FoodLogEntry[]> {
  return db.foodLogs.toArray();
}
