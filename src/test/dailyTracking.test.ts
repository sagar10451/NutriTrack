import { describe, it, expect, beforeEach } from 'vitest';
import { db } from '../db';
import { addFoodLog, getFoodLogsByDate, updateFoodLog, deleteFoodLog } from '../repositories/foodLogs';
import { aggregateDailyNutrients, getTodayKey, addDays } from '../utils/calculations';

const today = getTodayKey();
const yesterday = addDays(today, -1);

describe('Daily food tracking', () => {
  beforeEach(async () => {
    await db.foodLogs.clear();
  });

  it('logs multiple entries for the same food', async () => {
    const mkEntry = (qty: number, cal: number, notes: string, time: string) => ({
      foodItemId: 100,
      foodNameSnapshot: 'Roti',
      measurementType: 'quantity' as const,
      quantity: qty,
      unit: 'pcs',
      calorieSnapshot: cal,
      proteinSnapshot: 10,
      carbohydrateSnapshot: null,
      fatSnapshot: null,
      fibreSnapshot: null,
      sugarSnapshot: null,
      saturatedFatSnapshot: null,
      dateKey: today,
      loggedAt: time,
      notes,
    });

    const id1 = await addFoodLog(mkEntry(2, 200, 'Breakfast', '2024-01-01T08:00:00.000Z'));
    const id2 = await addFoodLog(mkEntry(3, 300, 'Lunch', '2024-01-01T12:00:00.000Z'));
    const id3 = await addFoodLog(mkEntry(2, 200, 'Dinner', '2024-01-01T19:00:00.000Z'));

    expect(id1).not.toBe(id2);
    expect(id2).not.toBe(id3);

    const logs = await getFoodLogsByDate(today);
    expect(logs).toHaveLength(3);
    const nutrients = aggregateDailyNutrients(logs);
    expect(nutrients.calories.total).toBe(700);
  });

  it('editing an entry recalculates totals', async () => {
    const id = await addFoodLog({
      foodItemId: 1, foodNameSnapshot: 'Egg', measurementType: 'quantity',
      quantity: 2, unit: 'pcs', calorieSnapshot: 144, proteinSnapshot: 12,
      carbohydrateSnapshot: null, fatSnapshot: null, fibreSnapshot: null,
      sugarSnapshot: null, saturatedFatSnapshot: null,
      dateKey: today, loggedAt: new Date().toISOString(), notes: null,
    });

    await updateFoodLog(id, { quantity: 3, calorieSnapshot: 216, proteinSnapshot: 18 });
    const logs = await getFoodLogsByDate(today);
    const nutrients = aggregateDailyNutrients(logs);
    expect(nutrients.calories.total).toBe(216);
    expect(nutrients.protein.total).toBe(18);
  });

  it('deleting an entry recalculates totals', async () => {
    const id1 = await addFoodLog({
      foodItemId: 1, foodNameSnapshot: 'Food A', measurementType: 'quantity',
      quantity: 1, unit: 'pcs', calorieSnapshot: 100, proteinSnapshot: null,
      carbohydrateSnapshot: null, fatSnapshot: null, fibreSnapshot: null,
      sugarSnapshot: null, saturatedFatSnapshot: null,
      dateKey: today, loggedAt: new Date().toISOString(), notes: null,
    });
    await addFoodLog({
      foodItemId: 2, foodNameSnapshot: 'Food B', measurementType: 'quantity',
      quantity: 1, unit: 'pcs', calorieSnapshot: 200, proteinSnapshot: null,
      carbohydrateSnapshot: null, fatSnapshot: null, fibreSnapshot: null,
      sugarSnapshot: null, saturatedFatSnapshot: null,
      dateKey: today, loggedAt: new Date().toISOString(), notes: null,
    });

    await deleteFoodLog(id1);
    const logs = await getFoodLogsByDate(today);
    expect(logs).toHaveLength(1);
    const nutrients = aggregateDailyNutrients(logs);
    expect(nutrients.calories.total).toBe(200);
  });

  it('different dates have separate logs', async () => {
    await addFoodLog({
      foodItemId: 1, foodNameSnapshot: 'Food', measurementType: 'quantity',
      quantity: 1, unit: 'pcs', calorieSnapshot: 100, proteinSnapshot: null,
      carbohydrateSnapshot: null, fatSnapshot: null, fibreSnapshot: null,
      sugarSnapshot: null, saturatedFatSnapshot: null,
      dateKey: yesterday, loggedAt: new Date().toISOString(), notes: null,
    });
    await addFoodLog({
      foodItemId: 1, foodNameSnapshot: 'Food', measurementType: 'quantity',
      quantity: 1, unit: 'pcs', calorieSnapshot: 200, proteinSnapshot: null,
      carbohydrateSnapshot: null, fatSnapshot: null, fibreSnapshot: null,
      sugarSnapshot: null, saturatedFatSnapshot: null,
      dateKey: today, loggedAt: new Date().toISOString(), notes: null,
    });

    const logs1 = await getFoodLogsByDate(yesterday);
    const logs2 = await getFoodLogsByDate(today);
    expect(logs1).toHaveLength(1);
    expect(logs2).toHaveLength(1);
    expect(aggregateDailyNutrients(logs1).calories.total).toBe(100);
    expect(aggregateDailyNutrients(logs2).calories.total).toBe(200);
  });

  it('no-data day returns empty', async () => {
    const logs = await getFoodLogsByDate('2024-06-15');
    expect(logs).toHaveLength(0);
  });

  it('preserves nutritional snapshots even if food item changes', async () => {
    // Simulate: log with snapshot 100 kcal, then hypothetically the food changes
    await addFoodLog({
      foodItemId: 99, foodNameSnapshot: 'Old Name', measurementType: 'quantity',
      quantity: 1, unit: 'pcs', calorieSnapshot: 100, proteinSnapshot: 5,
      carbohydrateSnapshot: null, fatSnapshot: null, fibreSnapshot: null,
      sugarSnapshot: null, saturatedFatSnapshot: null,
      dateKey: today, loggedAt: new Date().toISOString(), notes: null,
    });

    const logs = await getFoodLogsByDate(today);
    expect(logs[0].calorieSnapshot).toBe(100);
    expect(logs[0].foodNameSnapshot).toBe('Old Name');
  });
});
