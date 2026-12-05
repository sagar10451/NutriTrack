import { useState, useEffect, useCallback } from 'react';
import type { FoodLogEntry, WaterLogEntry, DailyNutrients } from '../types';
import { getFoodLogsByDate, addFoodLog as addFoodLogRepo, updateFoodLog as updateFoodLogRepo, deleteFoodLog as deleteFoodLogRepo } from '../repositories/foodLogs';
import { getWaterLogsByDate, addWaterLog as addWaterLogRepo, updateWaterLog as updateWaterLogRepo, deleteWaterLog as deleteWaterLogRepo } from '../repositories/waterLogs';
import { aggregateDailyNutrients } from '../utils/calculations';

export function useDailyData(dateKey: string) {
  const [foodLogs, setFoodLogs] = useState<FoodLogEntry[]>([]);
  const [waterLogs, setWaterLogs] = useState<WaterLogEntry[]>([]);
  const [nutrients, setNutrients] = useState<DailyNutrients | null>(null);
  const [totalWaterMl, setTotalWaterMl] = useState(0);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    const [fl, wl] = await Promise.all([
      getFoodLogsByDate(dateKey),
      getWaterLogsByDate(dateKey),
    ]);
    fl.sort((a, b) => a.loggedAt.localeCompare(b.loggedAt));
    wl.sort((a, b) => a.loggedAt.localeCompare(b.loggedAt));
    setFoodLogs(fl);
    setWaterLogs(wl);
    setNutrients(aggregateDailyNutrients(fl));
    setTotalWaterMl(wl.reduce((sum, w) => sum + w.amountMl, 0));
    setLoading(false);
  }, [dateKey]);

  useEffect(() => { load(); }, [load]);

  const addFoodLog = useCallback(async (entry: Omit<FoodLogEntry, 'id'>) => {
    await addFoodLogRepo(entry);
    await load();
  }, [load]);

  const updateFoodLog = useCallback(async (id: number, updates: Partial<FoodLogEntry>) => {
    await updateFoodLogRepo(id, updates);
    await load();
  }, [load]);

  const deleteFoodLog = useCallback(async (id: number) => {
    await deleteFoodLogRepo(id);
    await load();
  }, [load]);

  const addWaterLog = useCallback(async (amountMl: number, notes: string | null = null) => {
    await addWaterLogRepo({
      amountMl,
      dateKey,
      loggedAt: new Date().toISOString(),
      notes,
    });
    await load();
  }, [dateKey, load]);

  const updateWaterLog = useCallback(async (id: number, updates: Partial<WaterLogEntry>) => {
    await updateWaterLogRepo(id, updates);
    await load();
  }, [load]);

  const deleteWaterLog = useCallback(async (id: number) => {
    await deleteWaterLogRepo(id);
    await load();
  }, [load]);

  return {
    foodLogs, waterLogs, nutrients, totalWaterMl, loading,
    addFoodLog, updateFoodLog, deleteFoodLog,
    addWaterLog, updateWaterLog, deleteWaterLog,
    reload: load,
  };
}
