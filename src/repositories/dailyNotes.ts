import { db, scheduleCloudSync } from '../db';
import { addDays, getTodayKey } from '../utils/calculations';
import type { DailyNote } from '../types';

const oldestKeptDate = () => addDays(getTodayKey(), -6);

export async function getDailyNote(dateKey: string): Promise<DailyNote | undefined> {
  return db.dailyNotes.get(dateKey);
}

export async function getDailyNotesByDateRange(startKey: string, endKey: string): Promise<DailyNote[]> {
  return db.dailyNotes.where('dateKey').between(startKey, endKey, true, true).toArray();
}

export async function saveDailyNote(dateKey: string, note: string): Promise<void> {
  if (dateKey < oldestKeptDate()) {
    const existing = await db.dailyNotes.get(dateKey);
    if (existing?.perfect) await db.dailyNotes.put({ ...existing, note: '', updatedAt: new Date().toISOString() });
    else await db.dailyNotes.delete(dateKey);
    if (existing) scheduleCloudSync();
    return;
  }
  if (!note.trim()) {
    const existing = await db.dailyNotes.get(dateKey);
    if (!existing) return;
    await db.dailyNotes.put({ dateKey, note: '', perfect: existing.perfect ?? false, updatedAt: new Date().toISOString() });
  } else {
    const existing = await db.dailyNotes.get(dateKey);
    await db.dailyNotes.put({ dateKey, note: note.trim(), perfect: existing?.perfect ?? false, updatedAt: new Date().toISOString() });
  }
  scheduleCloudSync();
}

export async function deleteExpiredDailyNotes(): Promise<void> {
  const expired = (await db.dailyNotes.where('dateKey').below(oldestKeptDate()).toArray()).filter(entry => !entry.perfect).map(entry => entry.dateKey);
  if (!expired.length) return;
  await db.dailyNotes.bulkDelete(expired);
  scheduleCloudSync();
}

export async function savePerfectDay(dateKey: string, perfect: boolean): Promise<void> {
  const current = await db.dailyNotes.get(dateKey);
  await db.dailyNotes.put({ dateKey, note: current?.note ?? '', perfect, updatedAt: new Date().toISOString() });
  scheduleCloudSync();
}
