import { db, scheduleCloudSync } from '../db';
import type { ExerciseLogEntry } from '../types';
import { createRecordId } from '../services/recordIds';
import { markSyncRecordDeleted } from '../services/syncMetadata';
import { isDateEditable } from '../utils/calculations';

export async function getExerciseLogsByDate(dateKey: string): Promise<ExerciseLogEntry[]> {
  return db.exerciseLogs.where('dateKey').equals(dateKey).toArray();
}

export async function getExerciseLogsByDateRange(startKey: string, endKey: string): Promise<ExerciseLogEntry[]> {
  return db.exerciseLogs.where('dateKey').between(startKey, endKey, true, true).toArray();
}

export async function addExerciseLog(entry: Omit<ExerciseLogEntry, 'id'>): Promise<number> {
  if (!isDateEditable(entry.dateKey)) throw new Error('Logs older than 7 days are read-only.');
  const id = await db.exerciseLogs.add({ ...entry, id: createRecordId() } as ExerciseLogEntry);
  scheduleCloudSync();
  return id;
}

export async function updateExerciseLog(id: number, updates: Partial<ExerciseLogEntry>): Promise<void> {
  const existing = await db.exerciseLogs.get(id);
  if (existing && !isDateEditable(existing.dateKey)) throw new Error('Logs older than 7 days are read-only.');
  await db.exerciseLogs.update(id, { ...updates, updatedAt: new Date().toISOString() });
  scheduleCloudSync();
}

export async function deleteExerciseLog(id: number): Promise<void> {
  const existing = await db.exerciseLogs.get(id);
  if (existing && !isDateEditable(existing.dateKey)) throw new Error('Logs older than 7 days are read-only.');
  await db.exerciseLogs.delete(id);
  markSyncRecordDeleted('exerciseLogs', id);
  scheduleCloudSync();
}
