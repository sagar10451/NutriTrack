import { describe, it, expect, beforeEach } from 'vitest';
import { db } from '../db';
import { addWaterLog, getWaterLogsByDate, deleteWaterLog, updateWaterLog, getWaterLogsByDateRange } from '../repositories/waterLogs';
import { aggregateDailyNutrients, getTodayKey, addDays } from '../utils/calculations';
import { getFoodLogsByDate } from '../repositories/foodLogs';

const today = getTodayKey();

describe('Water tracking', () => {
  beforeEach(async () => {
    await db.waterLogs.clear();
    await db.foodLogs.clear();
  });

  it('adds water entries', async () => {
    await addWaterLog({ amountMl: 250, dateKey: today, loggedAt: new Date().toISOString(), notes: null });
    await addWaterLog({ amountMl: 500, dateKey: today, loggedAt: new Date().toISOString(), notes: null });
    const logs = await getWaterLogsByDate(today);
    expect(logs).toHaveLength(2);
    const total = logs.reduce((s, l) => s + l.amountMl, 0);
    expect(total).toBe(750);
  });

  it('water never contributes to calorie totals', async () => {
    await addWaterLog({ amountMl: 1000, dateKey: today, loggedAt: new Date().toISOString(), notes: null });
    const foodLogs = await getFoodLogsByDate(today);
    const nutrients = aggregateDailyNutrients(foodLogs);
    expect(nutrients.calories.total).toBe(0);
    expect(nutrients.calories.count).toBe(0);
  });

  it('edits water entries', async () => {
    const id = await addWaterLog({ amountMl: 250, dateKey: today, loggedAt: new Date().toISOString(), notes: null });
    await updateWaterLog(id, { amountMl: 500 });
    const logs = await getWaterLogsByDate(today);
    expect(logs[0].amountMl).toBe(500);
  });

  it('deletes water entries', async () => {
    const id = await addWaterLog({ amountMl: 250, dateKey: today, loggedAt: new Date().toISOString(), notes: null });
    await deleteWaterLog(id);
    const logs = await getWaterLogsByDate(today);
    expect(logs).toHaveLength(0);
  });

  it('aggregates water by date range', async () => {
    await addWaterLog({ amountMl: 500, dateKey: addDays(today, -2), loggedAt: new Date().toISOString(), notes: null });
    await addWaterLog({ amountMl: 750, dateKey: addDays(today, -1), loggedAt: new Date().toISOString(), notes: null });
    await addWaterLog({ amountMl: 1000, dateKey: today, loggedAt: new Date().toISOString(), notes: null });
    const logs = await getWaterLogsByDateRange(addDays(today, -2), today);
    expect(logs).toHaveLength(3);
    const total = logs.reduce((s, l) => s + l.amountMl, 0);
    expect(total).toBe(2250);
  });
});
