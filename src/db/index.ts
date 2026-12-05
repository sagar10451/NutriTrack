import Dexie, { type Table } from 'dexie';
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
import { loadAllFromCloud, saveAllToCloud } from '../services/cloudStorage';

export class NutriTrackDB extends Dexie {
  foodItems!: Table<FoodItem, number>;
  foodLogs!: Table<FoodLogEntry, number>;
  waterLogs!: Table<WaterLogEntry, number>;
  userProfile!: Table<UserProfile, number>;
  weightEntries!: Table<WeightEntry, number>;
  reminderSettings!: Table<ReminderSettings, number>;
  exerciseLogs!: Table<ExerciseLogEntry, number>;
  dailyNotes!: Table<DailyNote, string>;

  constructor() {
    super('NutriTrackDB');
    this.version(1).stores({
      foodItems: '++id, name, isWater, isActive, createdAt',
      foodLogs: '++id, foodItemId, dateKey, loggedAt',
      waterLogs: '++id, dateKey, loggedAt',
      userProfile: '++id',
      weightEntries: '++id, dateKey, loggedAt',
      reminderSettings: '++id',
    });
    this.version(2).stores({
      foodItems: '++id, name, isWater, isActive, isDeleted, parentFoodId, isTemp, createdAt',
      foodLogs: '++id, foodItemId, dateKey, loggedAt',
      waterLogs: '++id, dateKey, loggedAt',
      userProfile: '++id',
      weightEntries: '++id, dateKey, loggedAt',
      reminderSettings: '++id',
      exerciseLogs: '++id, dateKey, loggedAt',
    }).upgrade(async tx => {
      await tx.table('foodItems').toCollection().modify((item: Record<string, unknown>) => {
        item.foodType ??= 'solid';
        item.parentFoodId ??= null;
        item.childMultiplier ??= null;
        item.childNameSuffix ??= null;
        item.isTemp ??= false;
        item.isDeleted ??= false;
        item.deletedOn ??= null;
        item.transFat ??= null;
      });
      await tx.table('userProfile').toCollection().modify((profile: Record<string, unknown>) => {
        profile.weightLossGoalKgPerWeek ??= 0.5;
      });
    });
    this.version(3).stores({
      foodItems: '++id, name, isWater, isActive, isDeleted, parentFoodId, isTemp, createdAt',
      foodLogs: '++id, foodItemId, dateKey, loggedAt',
      waterLogs: '++id, dateKey, loggedAt',
      userProfile: '++id',
      weightEntries: '++id, dateKey, loggedAt',
      reminderSettings: '++id',
      exerciseLogs: '++id, dateKey, loggedAt',
    }).upgrade(async tx => {
      await tx.table('foodItems').toCollection().modify((item: Record<string, unknown>) => {
        item.foodType ??= 'solid'; item.parentFoodId ??= null; item.childMultiplier ??= null;
        item.childNameSuffix ??= null; item.isTemp ??= false; item.isDeleted ??= false;
        item.deletedOn ??= null; item.transFat ??= null;
      });
      await tx.table('userProfile').toCollection().modify((profile: Record<string, unknown>) => {
        profile.weightLossGoalKgPerWeek ??= 0.5;
      });
    });
    this.version(4).stores({
      foodItems: '++id, name, isWater, isActive, isDeleted, parentFoodId, isTemp, createdAt',
      foodLogs: '++id, foodItemId, dateKey, loggedAt',
      waterLogs: '++id, dateKey, loggedAt',
      userProfile: '++id',
      weightEntries: '++id, dateKey, loggedAt',
      reminderSettings: '++id',
      exerciseLogs: '++id, dateKey, loggedAt',
      dailyNotes: 'dateKey',
    });
  }
}

export const db = new NutriTrackDB();

// ─── Hydrate Dexie from iCloud on startup ────────────────────────────
async function hydrateFromCloud(): Promise<void> {
  const capacitor = typeof window !== 'undefined' ? (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor : undefined;
  if (!capacitor?.isNativePlatform?.()) return;
  try {
    const cloud = await loadAllFromCloud();

    // Only hydrate if Dexie is empty but iCloud has data (reinstall scenario)
    const localFoodCount = await db.foodItems.count();
    const cloudHasData = cloud.foodItems.length > 0 || cloud.foodLogs.length > 0 || cloud.waterLogs.length > 0 ||
      cloud.weightEntries.length > 0 || cloud.exerciseLogs.length > 0 || cloud.dailyNotes.length > 0 || cloud.profile !== null || cloud.reminderSettings !== null;

    if (localFoodCount === 0 && cloudHasData) {
      console.log('Restoring data from iCloud...');
      if (cloud.foodItems.length > 0) {
        await db.foodItems.bulkPut(cloud.foodItems);
      }
      if (cloud.foodLogs.length > 0) {
        await db.foodLogs.bulkPut(cloud.foodLogs);
      }
      if (cloud.waterLogs.length > 0) {
        await db.waterLogs.bulkPut(cloud.waterLogs);
      }
      if (cloud.profile) {
        await db.userProfile.put(cloud.profile);
      }
      if (cloud.weightEntries.length > 0) {
        await db.weightEntries.bulkPut(cloud.weightEntries);
      }
      if (cloud.reminderSettings) {
        await db.reminderSettings.put(cloud.reminderSettings);
      }
      if (cloud.exerciseLogs.length) await db.exerciseLogs.bulkPut(cloud.exerciseLogs);
      if (cloud.dailyNotes.length) await db.dailyNotes.bulkPut(cloud.dailyNotes);
      console.log('iCloud restore complete.');
    }
  } catch (e) {
    console.warn('iCloud hydration failed (normal on first run):', e);
  }
}

// ─── Sync current Dexie state to iCloud ──────────────────────────────
let syncTimeout: ReturnType<typeof setTimeout> | null = null;
let syncInFlight: Promise<void> | null = null;

async function writeCurrentDatabaseSnapshot(): Promise<void> {
  const capacitor = typeof window !== 'undefined' ? (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor : undefined;
  if (capacitor?.isNativePlatform?.()) {
    const [foodItems, foodLogs, waterLogs, profiles, weightEntries, reminders, exerciseLogs, dailyNotes] = await Promise.all([
      db.foodItems.toArray(), db.foodLogs.toArray(), db.waterLogs.toArray(), db.userProfile.toArray(),
      db.weightEntries.toArray(), db.reminderSettings.toArray(), db.exerciseLogs.toArray(), db.dailyNotes.toArray(),
    ]);
    await saveAllToCloud({
      foodItems, foodLogs, waterLogs, profile: profiles[0] ?? null, weightEntries,
      reminderSettings: reminders[0] ?? null, exerciseLogs, dailyNotes,
    });
  }
  void import('../services/remoteSync').then(({ scheduleAuthenticatedSync }) => scheduleAuthenticatedSync()).catch(() => undefined);
}

export async function syncCloudNow(): Promise<void> {
  if (syncTimeout) clearTimeout(syncTimeout);
  syncTimeout = null;
  if (syncInFlight) await syncInFlight;
  syncInFlight = writeCurrentDatabaseSnapshot();
  try {
    await syncInFlight;
  } finally {
    syncInFlight = null;
  }
}

export function scheduleCloudSync(): void {
  if (syncTimeout) clearTimeout(syncTimeout);
  syncTimeout = setTimeout(() => {
    syncTimeout = null;
    void syncCloudNow().catch(e => console.warn('Cloud sync failed:', e));
  }, 1500);
}

// ─── Seed defaults on first use ──────────────────────────────────────
export async function seedDefaults(): Promise<void> {
  // First, try to restore from iCloud
  await hydrateFromCloud();

  const waterExists = await db.foodItems.filter(item => item.isWater === true).first();
  if (!waterExists) {
    const now = new Date().toISOString();
    await db.foodItems.add({
      id: 1,
      name: 'Water',
      measurementType: 'millilitres',
      calories: 0,
      protein: 0,
      carbohydrates: 0,
      fat: 0,
      fibre: 0,
      sugar: 0,
      saturatedFat: 0,
      transFat: 0,
      defaultServingWeightGrams: null,
      isWater: true,
      isActive: true,
      createdAt: now,
      updatedAt: now,
    });
  }

  const tempFoodExists = await db.foodItems.filter(item => item.isTemp === true).first();
  if (!tempFoodExists) {
    const now = new Date().toISOString();
    await db.foodItems.add({
      id: 2,
      name: 'Temp Food', foodType: 'solid', isTemp: true, parentFoodId: null,
      childMultiplier: null, childNameSuffix: null, isDeleted: false, deletedOn: null,
      measurementType: 'quantity', calories: null, protein: null, carbohydrates: null,
      fat: null, fibre: null, sugar: null, saturatedFat: null, transFat: null,
      defaultServingWeightGrams: null, isWater: false, isActive: true,
      createdAt: now, updatedAt: now,
    });
  }

  const profileExists = await db.userProfile.count();
  if (profileExists === 0) {
    const now = new Date().toISOString();
    await db.userProfile.add({
      id: 1,
      age: null,
      sex: null,
      heightCm: null,
      currentWeightKg: null,
      targetWeightKg: null,
      dailyCalorieTarget: 1500,
      dailyWaterTargetMl: 2500,
      weightLossGoalKgPerWeek: 0.5,
      calorieTolerance: 100,
      orangeThresholdPercentage: 110,
      createdAt: now,
      updatedAt: now,
    });
  }

  const reminderExists = await db.reminderSettings.count();
  if (reminderExists === 0) {
    await db.reminderSettings.add({
      id: 1,
      enabled: false,
      reminders: [
        { time: '10:00', enabled: true, label: 'Morning reminder' },
        { time: '14:00', enabled: true, label: 'Afternoon reminder' },
        { time: '21:00', enabled: true, label: 'Evening reminder' },
      ],
      lastNotificationDate: null,
      lastNotificationTime: null,
    });
  }

  // Initial sync to iCloud after seeding
  scheduleCloudSync();
}
