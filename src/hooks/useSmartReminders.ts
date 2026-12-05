import { useState, useEffect, useCallback } from 'react';
import { getTodayKey, getDaysInRange } from '../utils/calculations';
import { getFoodLogsByDateRange } from '../repositories/foodLogs';
import { getWaterLogsByDateRange } from '../repositories/waterLogs';
import { getAllWeightEntries } from '../repositories/weightEntries';
import { aggregateDailyNutrients } from '../utils/calculations';
import type { FoodLogEntry, WaterLogEntry, DailyNutrients } from '../types';

export interface SmartReminder {
  id: string;
  type: 'weight' | 'weekly-report';
  title: string;
  message: string;
  dismissedKey: string; // localStorage key to track dismissal
}

export interface WeeklyReport {
  startKey: string;
  endKey: string;
  days: DayReport[];
  avgCalories: number;
  avgWaterMl: number;
  avgProtein: number;
  avgCarbs: number;
  avgFat: number;
  totalDaysLogged: number;
}

export interface DayReport {
  dateKey: string;
  calories: number;
  waterMl: number;
  protein: number;
  carbs: number;
  fat: number;
  nutrients: DailyNutrients;
  hasFoodData: boolean;
  hasWaterData: boolean;
}

function getMondayOfWeek(date: Date): Date {
  const d = new Date(date);
  const day = d.getDay();
  const diff = day === 0 ? -6 : 1 - day; // Monday = 1
  d.setDate(d.getDate() + diff);
  return d;
}

export function useSmartReminders() {
  const [reminders, setReminders] = useState<SmartReminder[]>([]);
  const [weeklyReport, setWeeklyReport] = useState<WeeklyReport | null>(null);
  const [loadingReport, setLoadingReport] = useState(false);

  const checkReminders = useCallback(async () => {
    const now = new Date();
    const dayOfWeek = now.getDay(); // 0=Sun, 1=Mon
    const hour = now.getHours();
    const todayKey = getTodayKey();
    const active: SmartReminder[] = [];

    // Ask Monday at 11 and repeat on Tuesday/Wednesday until a weight is recorded.
    const weightEntries = await getAllWeightEntries();
    const monday = getMondayOfWeek(now);
    const mondayKey = `${monday.getFullYear()}-${String(monday.getMonth() + 1).padStart(2, '0')}-${String(monday.getDate()).padStart(2, '0')}`;
    const weightEnteredThisWeek = weightEntries.some(entry => entry.dateKey >= mondayKey && entry.dateKey <= todayKey);
    const weightDismissKey = `reminder-weight-${todayKey}`;
    if (dayOfWeek >= 1 && dayOfWeek <= 3 && hour >= 11 && !weightEnteredThisWeek && !localStorage.getItem(weightDismissKey)) {
      active.push({
        id: 'weight',
        type: 'weight',
        title: 'Log your weight',
        message: dayOfWeek === 1 ? "It's Monday — time to record your weekly weight." : 'Add this week’s weight when you have a moment.',
        dismissedKey: weightDismissKey,
      });
    }

    // Sunday 10 PM+ — weekly report reminder
    const reportDismissKey = `reminder-report-${todayKey}`;
    if (dayOfWeek === 0 && hour >= 22 && !localStorage.getItem(reportDismissKey)) {
      active.push({
        id: 'weekly-report',
        type: 'weekly-report',
        title: 'Weekly report ready',
        message: 'Check your nutrition summary for this week.',
        dismissedKey: reportDismissKey,
      });
    }

    setReminders(active);
  }, []);

  useEffect(() => {
    checkReminders();
    // Re-check every minute
    const interval = setInterval(checkReminders, 60_000);
    return () => clearInterval(interval);
  }, [checkReminders]);

  const dismissReminder = useCallback((reminder: SmartReminder) => {
    localStorage.setItem(reminder.dismissedKey, '1');
    setReminders(prev => prev.filter(r => r.id !== reminder.id));
  }, []);

  const loadWeeklyReport = useCallback(async () => {
    setLoadingReport(true);
    const today = new Date();
    // Get the Monday of the current week
    const monday = getMondayOfWeek(today);
    const sunday = new Date(monday);
    sunday.setDate(monday.getDate() + 6);

    const startKey = `${monday.getFullYear()}-${String(monday.getMonth() + 1).padStart(2, '0')}-${String(monday.getDate()).padStart(2, '0')}`;
    const endKey = `${sunday.getFullYear()}-${String(sunday.getMonth() + 1).padStart(2, '0')}-${String(sunday.getDate()).padStart(2, '0')}`;
    const todayKey = getTodayKey();
    const actualEnd = endKey > todayKey ? todayKey : endKey;

    const [foodLogs, waterLogs] = await Promise.all([
      getFoodLogsByDateRange(startKey, actualEnd),
      getWaterLogsByDateRange(startKey, actualEnd),
    ]);

    const foodByDate = new Map<string, FoodLogEntry[]>();
    for (const l of foodLogs) {
      const arr = foodByDate.get(l.dateKey) ?? [];
      arr.push(l);
      foodByDate.set(l.dateKey, arr);
    }

    const waterByDate = new Map<string, WaterLogEntry[]>();
    for (const l of waterLogs) {
      const arr = waterByDate.get(l.dateKey) ?? [];
      arr.push(l);
      waterByDate.set(l.dateKey, arr);
    }

    const dayKeys = getDaysInRange(startKey, actualEnd);
    const days: DayReport[] = dayKeys.map(dk => {
      const fl = foodByDate.get(dk) ?? [];
      const wl = waterByDate.get(dk) ?? [];
      const nutrients = aggregateDailyNutrients(fl);
      const waterMl = wl.reduce((s, w) => s + w.amountMl, 0);
      return {
        dateKey: dk,
        calories: nutrients.calories.total,
        waterMl,
        protein: nutrients.protein.total,
        carbs: nutrients.carbohydrates.total,
        fat: nutrients.fat.total,
        nutrients,
        hasFoodData: fl.length > 0,
        hasWaterData: wl.length > 0,
      };
    });

    const daysWithFood = days.filter(d => d.hasFoodData);
    const daysWithWater = days.filter(d => d.hasWaterData);
    const n = daysWithFood.length || 1;
    const nw = daysWithWater.length || 1;

    const report: WeeklyReport = {
      startKey,
      endKey: actualEnd,
      days,
      avgCalories: Math.round(daysWithFood.reduce((s, d) => s + d.calories, 0) / n),
      avgWaterMl: Math.round(daysWithWater.reduce((s, d) => s + d.waterMl, 0) / nw),
      avgProtein: Math.round(daysWithFood.reduce((s, d) => s + d.protein, 0) / n * 10) / 10,
      avgCarbs: Math.round(daysWithFood.reduce((s, d) => s + d.carbs, 0) / n * 10) / 10,
      avgFat: Math.round(daysWithFood.reduce((s, d) => s + d.fat, 0) / n * 10) / 10,
      totalDaysLogged: daysWithFood.length,
    };

    setWeeklyReport(report);
    setLoadingReport(false);
  }, []);

  return { reminders, dismissReminder, weeklyReport, loadWeeklyReport, loadingReport };
}
