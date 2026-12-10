import { describe, it, expect } from 'vitest';
import {
  calculateNutrient,
  calculateAllNutrients,
  aggregateDailyNutrients,
  getCalorieStatus,
  calculateBMI,
  getBMICategory,
  roundDisplay,
  getTodayKey,
  formatDateKey,
  parseDateKey,
  addDays,
  getDaysInRange,
  getUnitLabel,
  getNutrientBasis,
  buildLogSnapshot,
} from '../utils/calculations';
import type { FoodItem, FoodLogEntry } from '../types';

// ─── calculateNutrient ───────────────────────────────────────────────
describe('calculateNutrient', () => {
  it('calculates grams-based nutrient', () => {
    // Roti: 297 kcal per 100g, logging 60g
    expect(calculateNutrient(297, 60, 'grams')).toBeCloseTo(178.2, 1);
  });

  it('calculates millilitre-based nutrient', () => {
    // Milk: 60 kcal per 100ml, logging 250ml
    expect(calculateNutrient(60, 250, 'millilitres')).toBeCloseTo(150, 1);
  });

  it('calculates quantity-based nutrient', () => {
    // Egg: 72 kcal per piece, logging 2
    expect(calculateNutrient(72, 2, 'quantity')).toBe(144);
  });

  it('returns null for null base value', () => {
    expect(calculateNutrient(null, 100, 'grams')).toBeNull();
  });

  it('returns 0 for zero quantity', () => {
    expect(calculateNutrient(100, 0, 'grams')).toBe(0);
  });

  it('handles decimal quantities', () => {
    expect(calculateNutrient(72, 0.5, 'quantity')).toBe(36);
  });

  it('handles explicit zero base value', () => {
    // Water: 0 cal
    expect(calculateNutrient(0, 500, 'millilitres')).toBe(0);
  });
});

// ─── calculateAllNutrients ───────────────────────────────────────────
describe('calculateAllNutrients', () => {
  const roti: FoodItem = {
    name: 'Roti', measurementType: 'grams',
    calories: 297, protein: 8, carbohydrates: 50, fat: 5,
    fibre: 3, sugar: null, saturatedFat: null,
    defaultServingWeightGrams: 30, isWater: false, isActive: true,
    createdAt: '', updatedAt: '',
  };

  it('calculates all nutrients for grams-based food', () => {
    const result = calculateAllNutrients(roti, 60);
    expect(result.calories).toBeCloseTo(178.2, 1);
    expect(result.protein).toBeCloseTo(4.8, 1);
    expect(result.sugar).toBeNull();
    expect(result.saturatedFat).toBeNull();
  });

  it('preserves null for missing nutrients', () => {
    const result = calculateAllNutrients(roti, 100);
    expect(result.sugar).toBeNull();
  });
});

// ─── buildLogSnapshot ────────────────────────────────────────────────
describe('buildLogSnapshot', () => {
  const egg: FoodItem = {
    name: 'Egg', measurementType: 'quantity',
    calories: 72, protein: 6, carbohydrates: 1, fat: 5,
    fibre: 0, sugar: null, saturatedFat: 2,
    defaultServingWeightGrams: 50, isWater: false, isActive: true,
    createdAt: '', updatedAt: '',
  };

  it('builds correct snapshot for 2 eggs', () => {
    const snapshot = buildLogSnapshot(egg, 2);
    expect(snapshot.calorieSnapshot).toBe(144);
    expect(snapshot.proteinSnapshot).toBe(12);
    expect(snapshot.sugarSnapshot).toBeNull();
    expect(snapshot.fibreSnapshot).toBe(0);
  });

  it('scales calcium in milligrams and keeps missing calcium unknown', () => {
    expect(buildLogSnapshot(egg, 2).calciumSnapshot).toBeNull();
    expect(buildLogSnapshot({ ...egg, calcium: 28 }, 2).calciumSnapshot).toBe(56);
    expect(buildLogSnapshot({ ...egg, calcium: 120, measurementType: 'millilitres' }, 250).calciumSnapshot).toBe(300);
    expect(aggregateDailyNutrients([
      makeFoodLog({ calciumSnapshot: 300 }),
      makeFoodLog({ calciumSnapshot: 0 }),
      makeFoodLog({}),
    ]).calcium).toMatchObject({ total: 300, count: 2, isPartial: true });
  });
});

// ─── aggregateDailyNutrients ─────────────────────────────────────────
describe('aggregateDailyNutrients', () => {
  it('sums known nutrients and tracks partial data', () => {
    const entries: FoodLogEntry[] = [
      makeFoodLog({ calorieSnapshot: 200, proteinSnapshot: 10, fatSnapshot: null }),
      makeFoodLog({ calorieSnapshot: 150, proteinSnapshot: null, fatSnapshot: 5 }),
    ];
    const result = aggregateDailyNutrients(entries);
    expect(result.calories.total).toBe(350);
    expect(result.calories.count).toBe(2);
    expect(result.calories.isPartial).toBe(false);
    expect(result.protein.total).toBe(10);
    expect(result.protein.count).toBe(1);
    expect(result.protein.isPartial).toBe(true);
  });

  it('handles empty entries', () => {
    const result = aggregateDailyNutrients([]);
    expect(result.calories.total).toBe(0);
    expect(result.calories.count).toBe(0);
  });

  it('correctly distinguishes explicit zero from null', () => {
    const entries: FoodLogEntry[] = [
      makeFoodLog({ calorieSnapshot: 0 }), // explicit zero
    ];
    const result = aggregateDailyNutrients(entries);
    expect(result.calories.total).toBe(0);
    expect(result.calories.count).toBe(1);
    expect(result.calories.isPartial).toBe(false);
  });

  it('handles all-null calorie snapshots', () => {
    const entries: FoodLogEntry[] = [
      makeFoodLog({ calorieSnapshot: null }),
      makeFoodLog({ calorieSnapshot: null }),
    ];
    const result = aggregateDailyNutrients(entries);
    expect(result.calories.total).toBe(0);
    expect(result.calories.count).toBe(0);
    expect(result.calories.isPartial).toBe(false);
  });
});

// ─── getCalorieStatus ────────────────────────────────────────────────
describe('getCalorieStatus', () => {
  const target = 1500;
  const tolerance = 100;
  const orangePct = 110; // 1650

  it('returns neutral when no entries', () => {
    expect(getCalorieStatus(0, target, tolerance, orangePct, false)).toBe('neutral');
  });

  it('returns below when under target - tolerance', () => {
    expect(getCalorieStatus(1300, target, tolerance, orangePct, true)).toBe('below');
  });

  it('returns on-track at lower green boundary', () => {
    expect(getCalorieStatus(1400, target, tolerance, orangePct, true)).toBe('on-track');
  });

  it('returns on-track at target', () => {
    expect(getCalorieStatus(1500, target, tolerance, orangePct, true)).toBe('on-track');
  });

  it('returns on-track at upper green boundary', () => {
    expect(getCalorieStatus(1600, target, tolerance, orangePct, true)).toBe('on-track');
  });

  it('returns above for orange zone', () => {
    expect(getCalorieStatus(1620, target, tolerance, orangePct, true)).toBe('above');
  });

  it('returns danger above orange threshold', () => {
    expect(getCalorieStatus(1700, target, tolerance, orangePct, true)).toBe('danger');
  });

  it('returns neutral when target is zero', () => {
    expect(getCalorieStatus(500, 0, tolerance, orangePct, true)).toBe('neutral');
  });

  it('handles different target values', () => {
    expect(getCalorieStatus(1900, 2000, 100, 110, true)).toBe('on-track');
    expect(getCalorieStatus(2150, 2000, 100, 110, true)).toBe('above');
    expect(getCalorieStatus(2300, 2000, 100, 110, true)).toBe('danger');
  });

  it('returns on-track at exact boundary (1650 with 110%)', () => {
    expect(getCalorieStatus(1650, target, tolerance, orangePct, true)).toBe('above');
  });
});

// ─── BMI ─────────────────────────────────────────────────────────────
describe('BMI calculations', () => {
  it('calculates BMI correctly', () => {
    const bmi = calculateBMI(70, 175);
    expect(bmi).toBeCloseTo(22.9, 1);
  });

  it('returns null for invalid values', () => {
    expect(calculateBMI(0, 175)).toBeNull();
    expect(calculateBMI(70, 0)).toBeNull();
  });

  it('categorizes BMI correctly', () => {
    expect(getBMICategory(17)).toBe('Underweight');
    expect(getBMICategory(22)).toBe('Normal');
    expect(getBMICategory(27)).toBe('Overweight');
    expect(getBMICategory(35)).toBe('Obese');
  });
});

// ─── roundDisplay ────────────────────────────────────────────────────
describe('roundDisplay', () => {
  it('rounds to 1 decimal place', () => {
    expect(roundDisplay(3.14159)).toBe(3.1);
    expect(roundDisplay(2.55)).toBe(2.6);
    expect(roundDisplay(100)).toBe(100);
  });
});

// ─── Date helpers ────────────────────────────────────────────────────
describe('date helpers', () => {
  it('getTodayKey returns YYYY-MM-DD', () => {
    const key = getTodayKey();
    expect(key).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('formatDateKey and parseDateKey round-trip', () => {
    const date = new Date(2024, 5, 15);
    const key = formatDateKey(date);
    expect(key).toBe('2024-06-15');
    const back = parseDateKey(key);
    expect(back.getFullYear()).toBe(2024);
    expect(back.getMonth()).toBe(5);
    expect(back.getDate()).toBe(15);
  });

  it('addDays works correctly', () => {
    expect(addDays('2024-01-01', 1)).toBe('2024-01-02');
    expect(addDays('2024-01-31', 1)).toBe('2024-02-01');
    expect(addDays('2024-03-01', -1)).toBe('2024-02-29');
  });

  it('getDaysInRange returns inclusive range', () => {
    const days = getDaysInRange('2024-01-01', '2024-01-03');
    expect(days).toEqual(['2024-01-01', '2024-01-02', '2024-01-03']);
  });
});

// ─── Unit/basis labels ───────────────────────────────────────────────
describe('labels', () => {
  it('getUnitLabel returns correct units', () => {
    expect(getUnitLabel('grams')).toBe('g');
    expect(getUnitLabel('millilitres')).toBe('ml');
    expect(getUnitLabel('quantity')).toBe('pcs');
  });

  it('getNutrientBasis returns correct basis', () => {
    expect(getNutrientBasis('grams')).toBe('per 100g');
    expect(getNutrientBasis('millilitres')).toBe('per 100ml');
    expect(getNutrientBasis('quantity')).toBe('per 1 piece');
  });
});

// ─── Helpers ─────────────────────────────────────────────────────────
function makeFoodLog(overrides: Partial<FoodLogEntry>): FoodLogEntry {
  return {
    id: Math.random(),
    foodItemId: 1,
    foodNameSnapshot: 'Test',
    measurementType: 'quantity',
    quantity: 1,
    unit: 'pcs',
    calorieSnapshot: null,
    proteinSnapshot: null,
    carbohydrateSnapshot: null,
    fatSnapshot: null,
    fibreSnapshot: null,
    sugarSnapshot: null,
    saturatedFatSnapshot: null,
    dateKey: '2024-01-01',
    loggedAt: new Date().toISOString(),
    notes: null,
    ...overrides,
  };
}
