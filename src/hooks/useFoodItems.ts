import { useState, useEffect, useCallback } from 'react';
import type { FoodItem } from '../types';
import {
  getActiveFoodItems,
  addFoodItem as addFoodItemRepo,
  updateFoodItem as updateFoodItemRepo,
  deactivateFoodItem as deactivateRepo,
  reactivateFoodItem as reactivateRepo,
  searchFoodItems as searchRepo,
  getFoodItemCount,
  getAllFoodItems,
} from '../repositories/foodItems';

export function useFoodItems() {
  const [items, setItems] = useState<FoodItem[]>([]);
  const [allItems, setAllItems] = useState<FoodItem[]>([]);
  const [count, setCount] = useState(0);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    const [active, all, c] = await Promise.all([getActiveFoodItems(), getAllFoodItems(), getFoodItemCount()]);
    // Sort water first
    active.sort((a, b) => {
      if (a.isWater && !b.isWater) return -1;
      if (!a.isWater && b.isWater) return 1;
      return a.name.localeCompare(b.name);
    });
    setItems(active);
    setAllItems(all);
    setCount(c);
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  const addFoodItem = useCallback(async (item: Omit<FoodItem, 'id' | 'createdAt' | 'updatedAt'>) => {
    const id = await addFoodItemRepo(item);
    await load();
    return id;
  }, [load]);

  const updateFoodItem = useCallback(async (id: number, updates: Partial<FoodItem>) => {
    await updateFoodItemRepo(id, updates);
    await load();
  }, [load]);

  const deactivateFoodItem = useCallback(async (id: number) => {
    await deactivateRepo(id);
    await load();
  }, [load]);

  const reactivateFoodItem = useCallback(async (id: number) => {
    await reactivateRepo(id);
    await load();
  }, [load]);

  const search = useCallback(async (query: string) => {
    if (!query.trim()) { await load(); return; }
    const results = await searchRepo(query);
    setItems(results);
  }, [load]);

  return { items, allItems, count, loading, addFoodItem, updateFoodItem, deactivateFoodItem, reactivateFoodItem, search, reload: load };
}
