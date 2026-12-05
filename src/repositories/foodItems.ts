import { db, scheduleCloudSync } from '../db';
import type { FoodItem } from '../types';
import { clearSyncRecordDeleted } from '../services/syncMetadata';
import { calculateAllNutrients } from '../utils/calculations';
import { createRecordId } from '../services/recordIds';

const MAX_FOOD_ITEMS = 300;

export async function getAllFoodItems(): Promise<FoodItem[]> {
  return db.foodItems.toArray();
}

export async function getActiveFoodItems(): Promise<FoodItem[]> {
  return db.foodItems.filter(item => item.isActive === true && item.isDeleted !== true).toArray();
}

export async function getFoodItemById(id: number): Promise<FoodItem | undefined> {
  return db.foodItems.get(id);
}

export async function getFoodItemCount(): Promise<number> {
  // Archived foods stay in storage for historical logs, but should not consume
  // an active library slot. The reserved one-off Temp Food row is excluded too.
  return db.foodItems.filter(item => item.isActive === true && item.isDeleted !== true && item.isTemp !== true).count();
}

export async function canAddFoodItem(): Promise<boolean> {
  const count = await getFoodItemCount();
  return count < MAX_FOOD_ITEMS;
}

export async function addFoodItem(item: Omit<FoodItem, 'id' | 'createdAt' | 'updatedAt'>): Promise<number> {
  const canAdd = await canAddFoodItem();
  if (!canAdd) throw new Error(`Food library limit reached (${MAX_FOOD_ITEMS} items)`);
  const now = new Date().toISOString();
  const id = await db.foodItems.add({ ...item, id: createRecordId(), createdAt: now, updatedAt: now } as FoodItem);
  scheduleCloudSync();
  return id;
}

export async function updateFoodItem(id: number, updates: Partial<FoodItem>): Promise<void> {
  const current = await db.foodItems.get(id);
  if (!current) return;
  const now = new Date().toISOString();
  await db.transaction('rw', db.foodItems, async () => {
    await db.foodItems.update(id, { ...updates, updatedAt: now });
    if (current.parentFoodId == null && typeof updates.name === 'string') {
      const children = await db.foodItems.where('parentFoodId').equals(id).toArray();
      for (const child of children) {
        await db.foodItems.update(child.id!, {
          name: `${updates.name.trim()}${child.childNameSuffix ?? ''}`,
          updatedAt: now,
        });
      }
    }
    if (current.parentFoodId == null && current.isTemp !== true) {
      const parent = { ...current, ...updates };
      const children = await db.foodItems.where('parentFoodId').equals(id).toArray();
      for (const child of children) {
        const multiplier = child.childMultiplier ?? 1;
        const nutrients = ['calories', 'protein', 'carbohydrates', 'fat', 'fibre', 'sugar', 'addedSugars', 'saturatedFat', 'transFat', 'cholesterol', 'sodium'] as const;
        const updatesForChild: Partial<FoodItem> = { updatedAt: now, foodType: parent.foodType, measurementType: parent.measurementType };
        for (const key of nutrients) updatesForChild[key] = parent[key] === null || parent[key] === undefined ? null : Math.round((parent[key]! * multiplier + Number.EPSILON) * 10) / 10;
        await db.foodItems.update(child.id!, updatesForChild);
      }
      if (!current.recipeIngredients) {
        const meals = await db.foodItems.toArray();
        const dependentMeals = meals.filter(item => item.recipeIngredients?.some(ingredient => ingredient.foodItemId === id));
        const keys = ['calories', 'protein', 'carbohydrates', 'fat', 'saturatedFat', 'transFat', 'fibre', 'sugar', 'addedSugars', 'cholesterol', 'sodium'] as const;
        for (const meal of dependentMeals) {
          const totals: Record<(typeof keys)[number], number | null> = Object.fromEntries(keys.map(key => [key, 0])) as Record<(typeof keys)[number], number | null>;
          for (const ingredient of meal.recipeIngredients ?? []) {
            const source = await db.foodItems.get(ingredient.foodItemId);
            if (!source) { for (const key of keys) totals[key] = null; continue; }
            const values = calculateAllNutrients(source, ingredient.quantity);
            for (const key of keys) totals[key] = totals[key] === null || values[key] === null ? null : (totals[key] ?? 0) + (values[key] ?? 0);
          }
          await db.foodItems.update(meal.id!, { ...totals, updatedAt: now });
        }
      }
    }
  });
  scheduleCloudSync();
}

export async function deactivateFoodItem(id: number): Promise<void> {
  const now = new Date().toISOString();
  const parent = await db.foodItems.get(id);
  await db.transaction('rw', db.foodItems, async () => {
    await db.foodItems.update(id, { isActive: false, isDeleted: true, deletedOn: now.slice(0, 10), updatedAt: now });
    if (parent && parent.parentFoodId == null) {
      const children = await db.foodItems.where('parentFoodId').equals(id).toArray();
      await Promise.all(children.map(child => db.foodItems.update(child.id!, { isActive: false, isDeleted: true, deletedOn: now.slice(0, 10), updatedAt: now })));
    }
  });
  scheduleCloudSync();
}

export async function reactivateFoodItem(id: number): Promise<void> {
  const item = await db.foodItems.get(id);
  const parent = item?.parentFoodId != null ? await db.foodItems.get(item.parentFoodId) : undefined;
  const now = new Date().toISOString();
  await db.transaction('rw', db.foodItems, async () => {
    if (parent?.id && parent.isDeleted === true) {
      await db.foodItems.update(parent.id, { isActive: true, isDeleted: false, deletedOn: null, updatedAt: now });
    }
    await db.foodItems.update(id, { isActive: true, isDeleted: false, deletedOn: null, updatedAt: now });
    if (item?.parentFoodId == null) {
      const children = await db.foodItems.where('parentFoodId').equals(id).toArray();
      await Promise.all(children.map(child => db.foodItems.update(child.id!, { isActive: true, isDeleted: false, deletedOn: null, updatedAt: now })));
    }
  });
  clearSyncRecordDeleted('foodItems', id);
  scheduleCloudSync();
}

export async function deleteFoodItem(id: number): Promise<void> {
  await deactivateFoodItem(id);
}

export async function searchFoodItems(query: string): Promise<FoodItem[]> {
  const items = await getActiveFoodItems();
  const q = query.toLowerCase();
  return items.filter(item => item.name.toLowerCase().includes(q));
}

export async function getWaterItem(): Promise<FoodItem | undefined> {
  return db.foodItems.filter(item => item.isWater === true).first();
}

export { MAX_FOOD_ITEMS };
