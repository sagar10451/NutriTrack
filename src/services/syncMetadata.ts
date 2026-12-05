export type SyncCollection = 'foodItems' | 'foodLogs' | 'waterLogs' | 'weightEntries' | 'exerciseLogs';
export type SyncTombstones = Partial<Record<SyncCollection, number[]>>;

const STORAGE_KEY = 'nutritrack_google_sync_tombstones_v1';

export function loadSyncTombstones(): SyncTombstones {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) as SyncTombstones : {};
  } catch {
    return {};
  }
}

export function mergeSyncTombstones(...sets: SyncTombstones[]): SyncTombstones {
  const merged: SyncTombstones = {};
  for (const set of sets) {
    for (const collection of ['foodItems', 'foodLogs', 'waterLogs', 'weightEntries', 'exerciseLogs'] as const) {
      const ids = set[collection] ?? [];
      if (ids.length) merged[collection] = [...new Set([...(merged[collection] ?? []), ...ids])];
    }
  }
  return merged;
}

export function saveSyncTombstones(tombstones: SyncTombstones): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(tombstones));
}

export function markSyncRecordDeleted(collection: SyncCollection, id: number): void {
  const tombstones = loadSyncTombstones();
  tombstones[collection] = [...new Set([...(tombstones[collection] ?? []), id])];
  saveSyncTombstones(tombstones);
}

export function clearSyncRecordDeleted(collection: SyncCollection, id: number): void {
  const tombstones = loadSyncTombstones();
  tombstones[collection] = (tombstones[collection] ?? []).filter(deletedId => deletedId !== id);
  saveSyncTombstones(tombstones);
}
