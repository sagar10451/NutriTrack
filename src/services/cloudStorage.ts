/**
 * iCloud Documents storage layer.
 *
 * On iOS (Capacitor), data is written to the iCloud Documents directory
 * via @capacitor/filesystem. Files sync to iCloud automatically and
 * survive app deletion + reinstall.
 *
 * On web, falls back to localStorage as a simple persistence layer.
 */

import type {
  FoodItem,
  FoodLogEntry,
  WaterLogEntry,
  UserProfile,
  WeightEntry,
  ReminderSettings,
  ExerciseLogEntry,
  DailyNote,
} from '../types';
import { nativeBridge } from './nativeBridge';

// ─── Platform detection ──────────────────────────────────────────────
function isCapacitorNative(): boolean {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const win = window as any;
  return typeof win.Capacitor !== 'undefined' && win.Capacitor.isNativePlatform();
}

function isCapacitorIos(): boolean {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const win = window as any;
  return typeof win.Capacitor !== 'undefined' && win.Capacitor.getPlatform?.() === 'ios';
}

// ─── File helpers ────────────────────────────────────────────────────
const CLOUD_DIR = 'NutriTrackData';

const FILES = {
  foodItems: `${CLOUD_DIR}/food-items.json`,
  foodLogs: `${CLOUD_DIR}/food-logs.json`,
  waterLogs: `${CLOUD_DIR}/water-logs.json`,
  profile: `${CLOUD_DIR}/profile.json`,
  weightEntries: `${CLOUD_DIR}/weight-entries.json`,
  reminderSettings: `${CLOUD_DIR}/reminder-settings.json`,
  exerciseLogs: `${CLOUD_DIR}/exercise-logs.json`,
  dailyNotes: `${CLOUD_DIR}/daily-notes.json`,
} as const;

type DataKey = keyof typeof FILES;

async function writeFile(path: string, data: string): Promise<void> {
  if (isCapacitorNative()) {
    const { Filesystem, Directory, Encoding } = await import('@capacitor/filesystem');
    try {
      await Filesystem.writeFile({
        path,
        data,
        directory: Directory.Documents,
        encoding: Encoding.UTF8,
        recursive: true,
      });
    } catch (e) {
      console.warn('iCloud write failed, falling back to localStorage:', e);
      localStorage.setItem(`nutritrack_${path}`, data);
    }
  } else {
    localStorage.setItem(`nutritrack_${path}`, data);
  }
}

async function readFile(path: string): Promise<string | null> {
  if (isCapacitorNative()) {
    const { Filesystem, Directory, Encoding } = await import('@capacitor/filesystem');
    try {
      const result = await Filesystem.readFile({
        path,
        directory: Directory.Documents,
        encoding: Encoding.UTF8,
      });
      return result.data as string;
    } catch {
      // File doesn't exist yet — check localStorage fallback
      return localStorage.getItem(`nutritrack_${path}`);
    }
  } else {
    return localStorage.getItem(`nutritrack_${path}`);
  }
}

// ─── Generic read/write for each data type ───────────────────────────
async function loadData<T>(key: DataKey): Promise<T | null> {
  const raw = await readFile(FILES[key]);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

async function saveData<T>(key: DataKey, data: T): Promise<void> {
  await writeFile(FILES[key], JSON.stringify(data));
}

// ─── Public API: per-table load/save ─────────────────────────────────
export async function loadFoodItems(): Promise<FoodItem[]> {
  return (await loadData<FoodItem[]>('foodItems')) ?? [];
}

export async function saveFoodItems(items: FoodItem[]): Promise<void> {
  await saveData('foodItems', items);
}

export async function loadFoodLogs(): Promise<FoodLogEntry[]> {
  return (await loadData<FoodLogEntry[]>('foodLogs')) ?? [];
}

export async function saveFoodLogs(logs: FoodLogEntry[]): Promise<void> {
  await saveData('foodLogs', logs);
}

export async function loadWaterLogs(): Promise<WaterLogEntry[]> {
  return (await loadData<WaterLogEntry[]>('waterLogs')) ?? [];
}

export async function saveWaterLogs(logs: WaterLogEntry[]): Promise<void> {
  await saveData('waterLogs', logs);
}

export async function loadProfile(): Promise<UserProfile | null> {
  return loadData<UserProfile>('profile');
}

export async function saveProfile(profile: UserProfile): Promise<void> {
  await saveData('profile', profile);
}

export async function loadWeightEntries(): Promise<WeightEntry[]> {
  return (await loadData<WeightEntry[]>('weightEntries')) ?? [];
}

export async function saveWeightEntries(entries: WeightEntry[]): Promise<void> {
  await saveData('weightEntries', entries);
}

export async function loadReminderSettings(): Promise<ReminderSettings | null> {
  return loadData<ReminderSettings>('reminderSettings');
}

export async function saveReminderSettings(settings: ReminderSettings): Promise<void> {
  await saveData('reminderSettings', settings);
}

export async function loadDailyNotes(): Promise<DailyNote[]> {
  return (await loadData<DailyNote[]>('dailyNotes')) ?? [];
}

export async function saveDailyNotes(notes: DailyNote[]): Promise<void> {
  await saveData('dailyNotes', notes);
}

// ─── Full backup/restore (all data at once) ──────────────────────────
export interface CloudBackup {
  foodItems: FoodItem[];
  foodLogs: FoodLogEntry[];
  waterLogs: WaterLogEntry[];
  profile: UserProfile | null;
  weightEntries: WeightEntry[];
  reminderSettings: ReminderSettings | null;
  exerciseLogs: ExerciseLogEntry[];
  dailyNotes: DailyNote[];
}

export async function loadAllFromCloud(): Promise<CloudBackup> {
  if (isCapacitorIos()) {
    try {
      const availability = await nativeBridge.checkICloud();
      const result = availability.available ? await nativeBridge.readICloudBackup() : null;
      if (result?.exists && result.data) {
        const parsed = JSON.parse(result.data) as Partial<CloudBackup>;
        if (Array.isArray(parsed.foodItems) && Array.isArray(parsed.foodLogs)) {
          return {
            foodItems: parsed.foodItems,
            foodLogs: parsed.foodLogs,
            waterLogs: parsed.waterLogs ?? [],
            profile: parsed.profile ?? null,
            weightEntries: parsed.weightEntries ?? [],
            reminderSettings: parsed.reminderSettings ?? null,
            exerciseLogs: parsed.exerciseLogs ?? [],
            dailyNotes: parsed.dailyNotes ?? [],
          };
        }
      }
    } catch (error) {
      console.warn('Could not read iCloud backup; checking the previous local backup:', error);
    }
  }

  const [foodItems, foodLogs, waterLogs, profile, weightEntries, reminderSettings, exerciseLogs, dailyNotes] = await Promise.all([
    loadFoodItems(),
    loadFoodLogs(),
    loadWaterLogs(),
    loadProfile(),
    loadWeightEntries(),
    loadReminderSettings(),
    loadData<ExerciseLogEntry[]>('exerciseLogs').then(value => value ?? []),
    loadDailyNotes(),
  ]);
  return { foodItems, foodLogs, waterLogs, profile, weightEntries, reminderSettings, exerciseLogs, dailyNotes };
}

export async function saveAllToCloud(backup: CloudBackup): Promise<void> {
  // Keep a local snapshot for migration/recovery, and write the authoritative
  // backup to the app's iCloud Drive ubiquity container on iOS.
  await Promise.all([
    saveFoodItems(backup.foodItems),
    saveFoodLogs(backup.foodLogs),
    saveWaterLogs(backup.waterLogs),
    backup.profile ? saveProfile(backup.profile) : Promise.resolve(),
    saveWeightEntries(backup.weightEntries),
    backup.reminderSettings ? saveReminderSettings(backup.reminderSettings) : Promise.resolve(),
    saveData('exerciseLogs', backup.exerciseLogs ?? []),
    saveDailyNotes(backup.dailyNotes ?? []),
  ]);

  if (isCapacitorIos()) {
    const availability = await nativeBridge.checkICloud();
    if (!availability.available) return;
    const result = await nativeBridge.writeICloudBackup({
      data: JSON.stringify({ schemaVersion: 1, savedAt: new Date().toISOString(), ...backup }),
    });
    if (!result.saved) throw new Error('iCloud did not confirm saving the backup.');
  }
}

export async function checkICloudAvailability(): Promise<{ available: boolean; message?: string }> {
  if (!isCapacitorIos()) {
    return { available: false, message: 'iCloud backup is available in the installed iPhone app.' };
  }
  return nativeBridge.checkICloud();
}
