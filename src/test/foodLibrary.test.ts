import { describe, it, expect, beforeEach } from 'vitest';
import { db, seedDefaults } from '../db';
import {
  getAllFoodItems, getActiveFoodItems, addFoodItem, updateFoodItem,
  deactivateFoodItem, reactivateFoodItem, searchFoodItems,
  getFoodItemCount, canAddFoodItem, getWaterItem,
} from '../repositories/foodItems';

describe('Food Library', () => {
  beforeEach(async () => {
    await db.foodItems.clear();
    await db.userProfile.clear();
    await db.reminderSettings.clear();
    await seedDefaults();
  });

  it('seeds default water item', async () => {
    const water = await getWaterItem();
    expect(water).toBeDefined();
    expect(water!.name).toBe('Water');
    expect(water!.isWater).toBe(true);
    expect(water!.calories).toBe(0);
  });

  it('adds a food item', async () => {
    const id = await addFoodItem({
      name: 'Roti', measurementType: 'grams',
      calories: 297, protein: 8, carbohydrates: 50, fat: 5,
      fibre: 3, sugar: null, saturatedFat: null,
      defaultServingWeightGrams: 30, isWater: false, isActive: true,
    });
    expect(id).toBeGreaterThan(0);
    const items = await getActiveFoodItems();
    const roti = items.find(i => i.name === 'Roti');
    expect(roti).toBeDefined();
    expect(roti!.calories).toBe(297);
    expect(roti!.sugar).toBeNull();
  });

  it('edits a food item', async () => {
    const id = await addFoodItem({
      name: 'Apple', measurementType: 'quantity',
      calories: 95, protein: null, carbohydrates: null, fat: null,
      fibre: null, sugar: null, saturatedFat: null,
      defaultServingWeightGrams: 180, isWater: false, isActive: true,
    });
    await updateFoodItem(id, { calories: 100 });
    const items = await getAllFoodItems();
    const apple = items.find(i => i.id === id);
    expect(apple!.calories).toBe(100);
  });

  it('deactivates and reactivates', async () => {
    const id = await addFoodItem({
      name: 'Bread', measurementType: 'grams',
      calories: 250, protein: 9, carbohydrates: 49, fat: 3,
      fibre: 2, sugar: 5, saturatedFat: 1,
      defaultServingWeightGrams: null, isWater: false, isActive: true,
    });
    await deactivateFoodItem(id);
    let active = await getActiveFoodItems();
    expect(active.find(i => i.id === id)).toBeUndefined();

    await reactivateFoodItem(id);
    active = await getActiveFoodItems();
    expect(active.find(i => i.id === id)).toBeDefined();
  });

  it('searches food items', async () => {
    await addFoodItem({ name: 'Roti', measurementType: 'quantity', calories: 100, protein: null, carbohydrates: null, fat: null, fibre: null, sugar: null, saturatedFat: null, defaultServingWeightGrams: null, isWater: false, isActive: true });
    await addFoodItem({ name: 'Rice', measurementType: 'grams', calories: 130, protein: null, carbohydrates: null, fat: null, fibre: null, sugar: null, saturatedFat: null, defaultServingWeightGrams: null, isWater: false, isActive: true });
    const results = await searchFoodItems('rot');
    expect(results).toHaveLength(1);
    expect(results[0].name).toBe('Roti');
  });

  it('enforces 300 item limit', async () => {
    // Start with 1 (water), add 299 more
    for (let i = 0; i < 299; i++) {
      await db.foodItems.add({
        name: `Food ${i}`, measurementType: 'quantity',
        calories: 100, protein: null, carbohydrates: null, fat: null,
        fibre: null, sugar: null, saturatedFat: null,
        defaultServingWeightGrams: null, isWater: false, isActive: true,
        createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
      });
    }
    const count = await getFoodItemCount();
    expect(count).toBe(300);
    const can = await canAddFoodItem();
    expect(can).toBe(false);
    await expect(addFoodItem({
      name: 'One Too Many', measurementType: 'quantity',
      calories: 50, protein: null, carbohydrates: null, fat: null,
      fibre: null, sugar: null, saturatedFat: null,
      defaultServingWeightGrams: null, isWater: false, isActive: true,
    })).rejects.toThrow('Food library limit reached');
  });

  it('handles optional nutritional fields', async () => {
    const id = await addFoodItem({
      name: 'Mystery Food', measurementType: 'quantity',
      calories: null, protein: null, carbohydrates: null, fat: null,
      fibre: null, sugar: null, saturatedFat: null,
      defaultServingWeightGrams: null, isWater: false, isActive: true,
    });
    const items = await getAllFoodItems();
    const item = items.find(i => i.id === id);
    expect(item!.calories).toBeNull();
    expect(item!.protein).toBeNull();
  });
});
