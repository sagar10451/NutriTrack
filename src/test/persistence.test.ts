import { describe, it, expect, beforeEach } from 'vitest';
import { db, seedDefaults } from '../db';
import { getProfile, updateProfile } from '../repositories/profile';
import { addFoodItem, getActiveFoodItems } from '../repositories/foodItems';
import { addFoodLog, getFoodLogsByDate } from '../repositories/foodLogs';
import { addWaterLog, getWaterLogsByDate } from '../repositories/waterLogs';
import { exportAllData, validateImportData } from '../services/exportImport';
import { getTodayKey } from '../utils/calculations';
import { mergeSyncedProfile } from '../utils/profileSync';

const today = getTodayKey();

describe('Persistence', () => {
  beforeEach(async () => {
    await db.foodItems.clear();
    await db.foodLogs.clear();
    await db.waterLogs.clear();
    await db.userProfile.clear();
    await db.weightEntries.clear();
    await db.reminderSettings.clear();
    await seedDefaults();
  });

  it('profile persists after update', async () => {
    await updateProfile({ dailyCalorieTarget: 2000, tabletLastDone: today, importantDates: [{ item: 'Service', lastDone: '', nextOn: today }] });
    const profile = await getProfile();
    expect(profile!.dailyCalorieTarget).toBe(2000);
    expect((await exportAllData()).profile).toMatchObject({ tabletLastDone: today, importantDates: [{ nextOn: today }] });
  });

  it('keeps the latest tablet entry when another device edits the profile', async () => {
    const profile = (await getProfile())!;
    const local = { ...profile, tabletLastDone: today, updatedAt: '2026-12-10T10:00:00Z' };
    const remote = { ...profile, personalNotes: 'Edited elsewhere', updatedAt: '2026-12-10T11:00:00Z' };
    expect(mergeSyncedProfile(local, remote)).toMatchObject({
      tabletLastDone: today,
      personalNotes: 'Edited elsewhere',
    });
  });

  it('food items persist across reads', async () => {
    await addFoodItem({
      name: 'TestFood', measurementType: 'grams',
      calories: 100, protein: null, carbohydrates: null, fat: null,
      fibre: null, sugar: null, saturatedFat: null, calcium: 120,
      defaultServingWeightGrams: null, isWater: false, isActive: true,
    });
    const items = await getActiveFoodItems();
    expect(items.find(i => i.name === 'TestFood')).toMatchObject({ calcium: 120 });
  });

  it('food logs persist across reads', async () => {
    await addFoodLog({
      foodItemId: 1, foodNameSnapshot: 'Test', measurementType: 'quantity',
      quantity: 1, unit: 'pcs', calorieSnapshot: 100,
      proteinSnapshot: null, carbohydrateSnapshot: null, fatSnapshot: null,
      fibreSnapshot: null, sugarSnapshot: null, saturatedFatSnapshot: null, calciumSnapshot: 120,
      dateKey: today, loggedAt: new Date().toISOString(), notes: null,
    });
    const logs = await getFoodLogsByDate(today);
    expect(logs).toHaveLength(1);
    expect(logs[0].calciumSnapshot).toBe(120);
  });

  it('water logs persist across reads', async () => {
    await addWaterLog({ amountMl: 250, dateKey: today, loggedAt: new Date().toISOString(), notes: null });
    const logs = await getWaterLogsByDate(today);
    expect(logs).toHaveLength(1);
  });

  it('export produces valid data', async () => {
    await addFoodLog({
      foodItemId: 1, foodNameSnapshot: 'Test', measurementType: 'quantity',
      quantity: 1, unit: 'pcs', calorieSnapshot: 100,
      proteinSnapshot: null, carbohydrateSnapshot: null, fatSnapshot: null,
      fibreSnapshot: null, sugarSnapshot: null, saturatedFatSnapshot: null,
      dateKey: today, loggedAt: new Date().toISOString(), notes: null,
    });
    const data = await exportAllData();
    expect(data.schemaVersion).toBe(1);
    expect(data.foodItems.length).toBeGreaterThan(0);
    expect(data.foodLogs).toHaveLength(1);
    expect(validateImportData(data)).toBe(true);
  });

  it('validateImportData rejects invalid data', () => {
    expect(validateImportData(null)).toBe(false);
    expect(validateImportData({})).toBe(false);
    expect(validateImportData({ schemaVersion: 'bad' })).toBe(false);
  });
});
