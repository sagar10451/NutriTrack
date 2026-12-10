import type { Session } from '@supabase/supabase-js';
import { db } from '../db';
import type { CloudBackup } from './cloudStorage';
import { loadSyncTombstones, mergeSyncTombstones, saveSyncTombstones, type SyncTombstones } from './syncMetadata';
import { supabase } from './supabase';
import { mergeSyncedProfile } from '../utils/profileSync';

interface SyncedSnapshot extends CloudBackup {
  tombstones: SyncTombstones;
}

interface CloudDataRow {
  payload: SyncedSnapshot;
  updated_at: string;
}

let activeUserId: string | null = null;
let initializedUserId: string | null = null;
let syncTimer: ReturnType<typeof setTimeout> | null = null;
let syncInFlight: Promise<void> | null = null;
const LAST_CLOUD_USER_KEY = 'nutritrack_last_cloud_user_v1';

async function currentSession(): Promise<Session | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.auth.getSession();
  if (error) throw error;
  return data.session;
}

async function localSnapshot(): Promise<SyncedSnapshot> {
  const [foodItems, foodLogs, waterLogs, profiles, weightEntries, reminders, exerciseLogs, dailyNotes] = await Promise.all([
    db.foodItems.toArray(), db.foodLogs.toArray(), db.waterLogs.toArray(), db.userProfile.toArray(),
    db.weightEntries.toArray(), db.reminderSettings.toArray(), db.exerciseLogs.toArray(), db.dailyNotes.toArray(),
  ]);
  return {
    foodItems, foodLogs, waterLogs, profile: profiles[0] ?? null, weightEntries,
    reminderSettings: reminders[0] ?? null, exerciseLogs, dailyNotes,
    tombstones: loadSyncTombstones(),
  };
}

function mergeById<T extends { id?: number; updatedAt?: string }>(local: T[], remote: T[], removed: number[] = []): T[] {
  const deleted = new Set(removed);
  const merged = new Map<number, T>();
  for (const record of remote) if (record.id !== undefined && !deleted.has(record.id)) merged.set(record.id, record);
  for (const record of local) {
    if (record.id === undefined || deleted.has(record.id)) continue;
    const previous = merged.get(record.id);
    if (!previous || !previous.updatedAt || !record.updatedAt || record.updatedAt >= previous.updatedAt) merged.set(record.id, record);
  }
  return [...merged.values()];
}

function mergeSnapshots(local: SyncedSnapshot, remote: SyncedSnapshot): SyncedSnapshot {
  const tombstones = mergeSyncTombstones(local.tombstones, remote.tombstones);
  const profile = mergeSyncedProfile(local.profile, remote.profile);
  const notes = new Map(remote.dailyNotes.map(note => [note.dateKey, note]));
  for (const note of local.dailyNotes) {
    const previous = notes.get(note.dateKey);
    if (!previous || note.updatedAt >= previous.updatedAt) notes.set(note.dateKey, note);
  }
  return {
    foodItems: mergeById(local.foodItems, remote.foodItems, tombstones.foodItems),
    foodLogs: mergeById(local.foodLogs, remote.foodLogs, tombstones.foodLogs),
    waterLogs: mergeById(local.waterLogs, remote.waterLogs, tombstones.waterLogs),
    weightEntries: mergeById(local.weightEntries, remote.weightEntries, tombstones.weightEntries),
    exerciseLogs: mergeById(local.exerciseLogs, remote.exerciseLogs, tombstones.exerciseLogs),
    dailyNotes: [...notes.values()],
    profile,
    reminderSettings: (remote.reminderSettings?.updatedAt ?? '') > (local.reminderSettings?.updatedAt ?? '')
      ? remote.reminderSettings : local.reminderSettings ?? remote.reminderSettings,
    tombstones,
  };
}

function snapshotsMatch(left: SyncedSnapshot, right: SyncedSnapshot): boolean {
  const canonical = (snapshot: SyncedSnapshot) => JSON.stringify({
    ...snapshot,
    foodItems: [...snapshot.foodItems].sort((a, b) => (a.id ?? 0) - (b.id ?? 0)),
    foodLogs: [...snapshot.foodLogs].sort((a, b) => (a.id ?? 0) - (b.id ?? 0)),
    waterLogs: [...snapshot.waterLogs].sort((a, b) => (a.id ?? 0) - (b.id ?? 0)),
    weightEntries: [...snapshot.weightEntries].sort((a, b) => (a.id ?? 0) - (b.id ?? 0)),
    exerciseLogs: [...snapshot.exerciseLogs].sort((a, b) => (a.id ?? 0) - (b.id ?? 0)),
    dailyNotes: [...snapshot.dailyNotes].sort((a, b) => a.dateKey.localeCompare(b.dateKey)),
  });
  return canonical(left) === canonical(right);
}

async function writeLocalSnapshot(snapshot: SyncedSnapshot): Promise<void> {
  await db.transaction('rw', [db.foodItems, db.foodLogs, db.waterLogs, db.userProfile, db.weightEntries, db.reminderSettings, db.exerciseLogs, db.dailyNotes], async () => {
    await Promise.all([
      db.foodItems.clear(), db.foodLogs.clear(), db.waterLogs.clear(), db.userProfile.clear(),
      db.weightEntries.clear(), db.reminderSettings.clear(), db.exerciseLogs.clear(), db.dailyNotes.clear(),
    ]);
    if (snapshot.foodItems.length) await db.foodItems.bulkPut(snapshot.foodItems);
    if (snapshot.foodLogs.length) await db.foodLogs.bulkPut(snapshot.foodLogs);
    if (snapshot.waterLogs.length) await db.waterLogs.bulkPut(snapshot.waterLogs);
    if (snapshot.profile) await db.userProfile.put(snapshot.profile);
    if (snapshot.weightEntries.length) await db.weightEntries.bulkPut(snapshot.weightEntries);
    if (snapshot.reminderSettings) await db.reminderSettings.put(snapshot.reminderSettings);
    if (snapshot.exerciseLogs.length) await db.exerciseLogs.bulkPut(snapshot.exerciseLogs);
    if (snapshot.dailyNotes.length) await db.dailyNotes.bulkPut(snapshot.dailyNotes);
  });
  saveSyncTombstones(snapshot.tombstones);
}

async function fetchRemoteSnapshot(userId: string): Promise<CloudDataRow | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.from('user_app_data').select('payload, updated_at').eq('user_id', userId).maybeSingle();
  if (error) throw error;
  return data as CloudDataRow | null;
}

async function saveRemoteSnapshot(userId: string, payload: SyncedSnapshot): Promise<void> {
  if (!supabase) return;
  const { error } = await supabase.from('user_app_data').upsert({
    user_id: userId,
    payload,
    updated_at: new Date().toISOString(),
  }, { onConflict: 'user_id' });
  if (error) throw error;
}

export async function initializeRemoteSync(userId: string): Promise<void> {
  if (!supabase) throw new Error('Cloud sync is not configured yet.');
  activeUserId = userId;
  initializedUserId = null;
  const remote = await fetchRemoteSnapshot(userId);
  if (remote?.payload) {
    const sameAccount = localStorage.getItem(LAST_CLOUD_USER_KEY) === userId;
    const snapshot = sameAccount ? mergeSnapshots(await localSnapshot(), remote.payload) : remote.payload;
    await writeLocalSnapshot(snapshot);
    if (sameAccount && !snapshotsMatch(snapshot, remote.payload)) await saveRemoteSnapshot(userId, snapshot);
  } else {
    await saveRemoteSnapshot(userId, await localSnapshot());
  }
  localStorage.setItem(LAST_CLOUD_USER_KEY, userId);
  initializedUserId = userId;
}

export function allowCachedOfflineSession(userId: string): boolean {
  if (localStorage.getItem(LAST_CLOUD_USER_KEY) !== userId) return false;
  activeUserId = userId;
  initializedUserId = userId;
  return true;
}

async function synchronizeActiveUser(): Promise<void> {
  const session = await currentSession();
  if (!session || session.user.id !== activeUserId || initializedUserId !== session.user.id) return;

  const remote = await fetchRemoteSnapshot(session.user.id);
  const local = await localSnapshot();
  if (!remote?.payload) {
    await saveRemoteSnapshot(session.user.id, local);
    return;
  }
  const merged = mergeSnapshots(local, remote.payload);
  if (!snapshotsMatch(merged, local)) await writeLocalSnapshot(merged);
  if (!snapshotsMatch(merged, remote.payload)) await saveRemoteSnapshot(session.user.id, merged);
}

export function scheduleAuthenticatedSync(): void {
  if (!activeUserId || activeUserId !== initializedUserId) return;
  if (syncTimer) clearTimeout(syncTimer);
  syncTimer = setTimeout(() => {
    syncTimer = null;
    if (syncInFlight) {
      scheduleAuthenticatedSync();
      return;
    }
    syncInFlight = synchronizeActiveUser().catch(error => console.warn('Cloud sync failed:', error)).finally(() => { syncInFlight = null; });
  }, 1200);
}

export async function refreshAuthenticatedData(): Promise<void> {
  if (!activeUserId || activeUserId !== initializedUserId) return;
  if (syncTimer) { clearTimeout(syncTimer); syncTimer = null; }
  if (syncInFlight) await syncInFlight;
  syncInFlight = synchronizeActiveUser();
  try {
    await syncInFlight;
  } finally {
    syncInFlight = null;
  }
}

export function clearRemoteSyncSession(): void {
  activeUserId = null;
  initializedUserId = null;
  if (syncTimer) clearTimeout(syncTimer);
  syncTimer = null;
}
