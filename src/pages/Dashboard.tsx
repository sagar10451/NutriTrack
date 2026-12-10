import { useState, useCallback, useMemo, useEffect, useRef } from 'react';
import { Plus, Pencil, Trash2, Droplets, Utensils, Calendar, Search, PlusCircle, Bell, Scale, Dumbbell, Copy } from 'lucide-react';
import { useDailyData } from '../hooks/useDailyData';
import { useProfile } from '../hooks/useProfile';
import { useFoodItems } from '../hooks/useFoodItems';
import { useSmartReminders } from '../hooks/useSmartReminders';
import { getTodayKey, addDays, parseDateKey, formatDisplayDate, roundDisplay, roundProtein, getCalorieStatus, getStatusColor, getStatusLabel, getUnitLabel, getNutrientBasis, buildLogSnapshot, calculateMaintenanceCalories, calculateDailyCalorieTarget, getNutrientColor, getNutrientUnit, isDateEditable, SNAPSHOT_MAP } from '../utils/calculations';
import FoodFormModal from '../components/FoodFormModal';
import ConfirmDialog from '../components/ConfirmDialog';
import Toast from '../components/Toast';
import EmptyState from '../components/EmptyState';
import Modal from '../components/Modal';
import WeeklyReportModal from '../components/WeeklyReportModal';
import ChildFoodModal from '../components/ChildFoodModal';
import TempFoodModal, { type TempFoodData } from '../components/TempFoodModal';
import BuildMealModal from '../components/BuildMealModal';
import FoodImportButton from '../components/FoodImportButton';
import { addExerciseLog, deleteExerciseLog, getExerciseLogsByDate, updateExerciseLog } from '../repositories/exerciseLogs';
import type { ExerciseLogEntry, FoodItem, FoodLogEntry, WaterLogEntry } from '../types';
import { validateWaterAmount, validateQuantity, validateWeight } from '../utils/validation';
import { deleteExpiredDailyNotes, getDailyNote, saveDailyNote } from '../repositories/dailyNotes';
import type { NutrientKey } from '../utils/calculations';
import AppExpiryCountdown from '../components/AppExpiryCountdown';
import SdmStreaks from '../components/SdmStreaks';
import TabletReminder from '../components/TabletReminder';
import { SDM_METRICS, type SdmMetric } from '../utils/sdmStreaks';

export default function Dashboard() {
  const [today, setToday] = useState(getTodayKey);
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const dateKey = selectedDate ?? today;
  const { foodLogs, waterLogs, nutrients, totalWaterMl, loading, addFoodLog, updateFoodLog, deleteFoodLog, addWaterLog, updateWaterLog, deleteWaterLog } = useDailyData(dateKey);
  const { profile } = useProfile();
  const { items: foodItems, allItems, addFoodItem, updateFoodItem, deactivateFoodItem, count, reload: reloadFoodItems } = useFoodItems();
  const [exerciseLogs, setExerciseLogs] = useState<ExerciseLogEntry[]>([]);
  const [showExerciseForm, setShowExerciseForm] = useState(false);
  const [exerciseName, setExerciseName] = useState('');
  const [exerciseCalories, setExerciseCalories] = useState('');
  const [exerciseError, setExerciseError] = useState<string | null>(null);
  const [editingExerciseId, setEditingExerciseId] = useState<number | null>(null);
  const [dailyNote, setDailyNote] = useState('');
  const [dailyNoteBusy, setDailyNoteBusy] = useState(false);

  // Food library search
  const [foodSearch, setFoodSearch] = useState('');

  // Create food modal
  const [showCreateFood, setShowCreateFood] = useState(false);
  const [editFoodItem, setEditFoodItem] = useState<FoodItem | null>(null);
  const [removeFoodItem, setRemoveFoodItem] = useState<FoodItem | null>(null);
  const [showEditToggle, setShowEditToggle] = useState(false);
  const [childFoodParent, setChildFoodParent] = useState<FoodItem | null>(null);
  const [showTempFood, setShowTempFood] = useState(false);
  const [tempDraft, setTempDraft] = useState<TempFoodData | null>(null);
  const [showMealBuilder, setShowMealBuilder] = useState(false);
  const [editMeal, setEditMeal] = useState<FoodItem | null>(null);
  const [selectedNutrientDetail, setSelectedNutrientDetail] = useState<NutrientKey | 'fluids' | null>(null);

  // Edit food log entry
  const [editEntry, setEditEntry] = useState<FoodLogEntry | null>(null);
  const [editQuantity, setEditQuantity] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [editError, setEditError] = useState<string | null>(null);

  const [deleteConfirm, setDeleteConfirm] = useState<{ type: 'food' | 'water'; id: number } | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [showWaterCustom, setShowWaterCustom] = useState(false);
  const [customWater, setCustomWater] = useState('');
  const [waterError, setWaterError] = useState<string | null>(null);
  const [editWater, setEditWater] = useState<WaterLogEntry | null>(null);

  // Smart reminders (bell icon)
  const { reminders, dismissReminder, weeklyReport, loadWeeklyReport, loadingReport } = useSmartReminders();
  const [showBellMenu, setShowBellMenu] = useState(false);
  const bellMenuRef = useRef<HTMLDivElement>(null);
  const [showDateMenu, setShowDateMenu] = useState(false);
  const [showWeeklyReport, setShowWeeklyReport] = useState(false);
  const [showWeightPrompt, setShowWeightPrompt] = useState(false);
  const [promptWeight, setPromptWeight] = useState('');
  const [promptWeightError, setPromptWeightError] = useState<string | null>(null);

  useEffect(() => {
    if (!showBellMenu) return;
    const closeOnOutsideClick = (event: PointerEvent) => {
      if (!bellMenuRef.current?.contains(event.target as Node)) setShowBellMenu(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setShowBellMenu(false);
    };
    document.addEventListener('pointerdown', closeOnOutsideClick);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('pointerdown', closeOnOutsideClick);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [showBellMenu]);

  useEffect(() => {
    let timer: number;
    const refreshToday = () => {
      window.clearTimeout(timer);
      const day = getTodayKey();
      setToday(day);
      const midnight = parseDateKey(addDays(day, 1)).getTime();
      timer = window.setTimeout(refreshToday, Math.max(0, midnight - Date.now()));
    };
    refreshToday();
    document.addEventListener('visibilitychange', refreshToday);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', refreshToday);
    };
  }, []);

  const isToday = dateKey === today;
  const selectableDateKeys = Array.from({ length: 7 }, (_, offset) => addDays(today, -offset));
  useEffect(() => {
    if (isToday) return;
    const timer = window.setTimeout(() => setSelectedDate(null), 5 * 60 * 1000);
    return () => window.clearTimeout(timer);
  }, [dateKey, isToday]);
  const tolerance = profile?.calorieTolerance ?? 100;
  const orangePct = profile?.orangeThresholdPercentage ?? 110;
  const waterTarget = profile?.dailyWaterTargetMl ?? 2500;
  const olderAdultCalciumReference = (profile?.age ?? 0) >= 71;
  const adultMaleCalciumTarget = olderAdultCalciumReference ? 1200 : 1000;
  const editable = isDateEditable(dateKey);
  const maintenance = profile && profile.currentWeightKg ? calculateMaintenanceCalories(profile, profile.currentWeightKg) : null;
  const exerciseTotal = exerciseLogs.reduce((sum, entry) => sum + entry.caloriesBurned, 0);
  const target = maintenance !== null
    ? calculateDailyCalorieTarget(maintenance, profile?.weightLossGoalKgPerWeek ?? 0.5, exerciseTotal)
    : 0;

  const totalCalories = nutrients?.calories.total ?? 0;
  const otherFluidMl = foodLogs.reduce((sum, log) => sum + (log.fluidAmountMl ?? 0), 0);
  const totalFluidMl = totalWaterMl + otherFluidMl;
  const breakdownEntries = useMemo(() => {
    type Entry = { id: string; name: string; amount: number; unit: string };
    if (selectedNutrientDetail === 'fluids') {
      return [
        ...foodLogs.filter(log => (log.fluidAmountMl ?? 0) > 0).map(log => ({ id: `food-${log.id}`, name: log.foodNameSnapshot, amount: log.fluidAmountMl ?? 0, unit: 'ml' })),
        ...waterLogs.filter(log => !log.notes?.startsWith('SDM:')).map(log => ({ id: `water-${log.id}`, name: 'Water', amount: log.amountMl, unit: 'ml' })),
      ].sort((a, b) => b.amount - a.amount);
    }
    if (!selectedNutrientDetail) return [] as Entry[];
    const unit = getNutrientUnit(selectedNutrientDetail);
    return foodLogs.flatMap(log => {
      const amount = log[SNAPSHOT_MAP[selectedNutrientDetail]];
      return typeof amount === 'number'
        ? [{ id: String(log.id), name: `${log.foodNameSnapshot} × ${log.quantity} ${log.unit}`, amount, unit }]
        : [];
    }).sort((a, b) => b.amount - a.amount);
  }, [selectedNutrientDetail, foodLogs, waterLogs]);
  const hasEntries = foodLogs.length > 0;
  const progress = target > 0 ? (totalCalories / target) * 100 : 0;
  const overTarget = totalCalories > target;
  const remaining = overTarget ? totalCalories - target : target - totalCalories;
  const status = getCalorieStatus(totalCalories, target, tolerance, orangePct, hasEntries);
  const statusColor = getStatusColor(status);
  const statusLabel = getStatusLabel(status);

  const waterProgress = waterTarget > 0 ? (totalWaterMl / waterTarget) * 100 : 0;

  // Filter food items (exclude water) for the inline library
  const nonWaterFoods = useMemo(() => foodItems.filter(f => !f.isWater && f.isDeleted !== true && (!showEditToggle || !f.isTemp)), [foodItems, showEditToggle]);
  const foodGroups = useMemo(() => {
    const query = foodSearch.toLowerCase().trim();
    const matches = (food: FoodItem) => !query || query.split(/\s+/).every(word => food.name.toLowerCase().includes(word));
    const parents = nonWaterFoods
      .filter(food => food.parentFoodId == null && !food.isTemp && (matches(food) || nonWaterFoods.some(child => child.parentFoodId === food.id && matches(child))))
      .sort((a, b) => a.name.localeCompare(b.name));
    return parents.map(parent => ({
      parent,
      children: nonWaterFoods.filter(food => food.parentFoodId === parent.id && food.isActive && food.isDeleted !== true && (!query || matches(parent) || matches(food))),
    }));
  }, [nonWaterFoods, foodSearch]);

  useEffect(() => {
    getExerciseLogsByDate(dateKey).then(setExerciseLogs);
  }, [dateKey, foodLogs.length]);

  useEffect(() => {
    let active = true;
    setDailyNote('');
    void (async () => {
      await deleteExpiredDailyNotes();
      const entry = await getDailyNote(dateKey);
      if (active) setDailyNote(entry?.note ?? '');
    })().catch(error => console.warn('Could not load daily note:', error));
    return () => { active = false; };
  }, [dateKey]);

  useEffect(() => {
    const tempFoodIds = new Set(foodItems.filter(item => item.isTemp).map(item => item.id));
    const savedTempLog = [...foodLogs].reverse().find(log => tempFoodIds.has(log.foodItemId) && log.tempFoodData);
    try { setTempDraft(savedTempLog?.tempFoodData ? JSON.parse(savedTempLog.tempFoodData) as TempFoodData : JSON.parse(localStorage.getItem(`nutritrack-temp-${dateKey}`) ?? 'null') as TempFoodData | null); }
    catch { setTempDraft(null); }
  }, [dateKey, foodLogs, foodItems]);

  useEffect(() => {
    const cleanup = () => { void deleteExpiredDailyNotes().catch(error => console.warn('Could not remove expired daily notes:', error)); };
    const timer = window.setInterval(cleanup, 60 * 60 * 1000);
    return () => window.clearInterval(timer);
  }, []);

  const handleSaveDailyNote = async () => {
    if (!editable || dailyNoteBusy) return;
    setDailyNoteBusy(true);
    try {
      await saveDailyNote(dateKey, dailyNote);
      setToast('Daily note saved');
    } catch (error) {
      setToast(error instanceof Error ? error.message : 'Could not save daily note.');
    } finally { setDailyNoteBusy(false); }
  };

  const handleAddWater = useCallback(async (amount: number) => {
    await addWaterLog(amount);
    setToast(`+${amount} ml water logged`);
  }, [addWaterLog]);

  const handleCustomWater = async () => {
    const err = validateWaterAmount(customWater);
    if (err) { setWaterError(err); return; }
    const amount = Number(customWater);
    await addWaterLog(amount);
    setToast(`+${amount} ml water logged`);
    setShowWaterCustom(false);
    setCustomWater('');
    setWaterError(null);
  };

  const handleEditWaterSave = async () => {
    if (!editWater) return;
    const err = validateWaterAmount(customWater);
    if (err) { setWaterError(err); return; }
    await updateWaterLog(editWater.id!, { amountMl: Number(customWater) });
    setToast('Water entry updated');
    setEditWater(null);
    setShowWaterCustom(false);
    setCustomWater('');
    setWaterError(null);
  };

  const handleDeleteConfirm = async () => {
    if (!deleteConfirm) return;
    if (deleteConfirm.type === 'food') {
      await deleteFoodLog(deleteConfirm.id);
      setToast('Food entry deleted');
    } else {
      await deleteWaterLog(deleteConfirm.id);
      setToast('Water entry deleted');
    }
  };

  // Food list uses a one-tap default serving. Temp Food is the only item that opens a form.
  const handleQuickLog = async (food: FoodItem) => {
    if (!editable) { setToast('Logs older than 7 days are read-only'); return; }
    if (food.isTemp) { setShowTempFood(true); return; }
    const quantity = food.parentFoodId != null ? 1 : (food.measurementType === 'quantity' ? 1 : 100);
    const snapshot = food.parentFoodId != null
      ? {
          calorieSnapshot: food.calories, proteinSnapshot: food.protein, carbohydrateSnapshot: food.carbohydrates,
          fatSnapshot: food.fat, fibreSnapshot: food.fibre, sugarSnapshot: food.sugar,
          addedSugarsSnapshot: food.addedSugars ?? null,
          saturatedFatSnapshot: food.saturatedFat, transFatSnapshot: food.transFat ?? null,
          cholesterolSnapshot: food.cholesterol ?? null, sodiumSnapshot: food.sodium ?? null,
          calciumSnapshot: food.calcium ?? null,
        }
      : buildLogSnapshot(food, quantity);
    await addFoodLog({
      foodItemId: food.id!, foodNameSnapshot: food.name, measurementType: food.measurementType,
      quantity, unit: food.parentFoodId != null ? 'serving' : getUnitLabel(food.measurementType), ...snapshot, dateKey,
      loggedAt: new Date().toISOString(), notes: null,
      fluidAmountMl: food.foodType === 'liquid' && food.measurementType === 'millilitres' ? (food.childMultiplier ?? 1) * 100 : 0,
    });
    setToast(`${food.name} logged`);
  };

  const handleTempLog = async (data: TempFoodData) => {
    const tempItem = foodItems.find(item => item.isTemp);
    if (!tempItem?.id) throw new Error('Temp Food is missing from the food list.');
    const quantity = data.servingQuantity * data.multiplier;
    const mult = data.multiplier;
    const measurementType = data.unit === 'g' ? 'grams' : data.unit === 'ml' ? 'millilitres' : 'quantity';
    await addFoodLog({
      foodItemId: tempItem.id, foodNameSnapshot: data.description, measurementType, quantity, unit: data.unit === 'pcs' ? 'item' : data.unit,
      calorieSnapshot: data.calories * mult, proteinSnapshot: data.protein * mult,
      carbohydrateSnapshot: data.carbohydrates * mult, fatSnapshot: data.fat * mult,
      transFatSnapshot: data.transFat * mult, saturatedFatSnapshot: data.saturatedFat * mult, addedSugarsSnapshot: null,
      fibreSnapshot: data.fibre * mult, sugarSnapshot: data.sugar * mult,
      cholesterolSnapshot: data.cholesterol * mult, sodiumSnapshot: data.sodium * mult,
      calciumSnapshot: data.calcium == null ? null : data.calcium * mult,
      dateKey, loggedAt: new Date().toISOString(), notes: null,
      fluidAmountMl: data.unit === 'ml' ? quantity : 0,
      tempFoodData: JSON.stringify(data),
    });
    localStorage.setItem(`nutritrack-temp-${dateKey}`, JSON.stringify(data));
    setTempDraft(data);
    setToast(`${data.description} logged`);
  };

  const handleBuildMealSave = async (data: Omit<FoodItem, 'id' | 'createdAt' | 'updatedAt'>, oldId?: number) => {
    if (!editable) throw new Error('This day is read-only.');
    const duplicate = oldId ? undefined : foodItems.find(item => item.name.toLowerCase() === data.name.toLowerCase() && item.recipeIngredients);
    const updateId = oldId ?? duplicate?.id;
    const mealId = updateId ?? await addFoodItem(data);
    if (updateId) await updateFoodItem(updateId, data);
    await addFoodLog({
      foodItemId: mealId,
      foodNameSnapshot: data.name,
      measurementType: 'quantity',
      quantity: 1,
      unit: 'serving',
      calorieSnapshot: data.calories,
      proteinSnapshot: data.protein,
      carbohydrateSnapshot: data.carbohydrates,
      fatSnapshot: data.fat,
      saturatedFatSnapshot: data.saturatedFat,
      transFatSnapshot: data.transFat ?? null,
      fibreSnapshot: data.fibre,
      sugarSnapshot: data.sugar,
      addedSugarsSnapshot: data.addedSugars ?? null,
      cholesterolSnapshot: data.cholesterol ?? null,
      sodiumSnapshot: data.sodium ?? null,
      calciumSnapshot: data.calcium ?? null,
      dateKey,
      loggedAt: new Date().toISOString(),
      notes: null,
    });
    setToast('Meal saved and logged');
    setEditMeal(null);
  };

  const handleSdmLog = async (letter: SdmMetric) => {
    if (!editable) return;
    await addWaterLog(0, `SDM:${letter}`);
    setToast(`${letter} logged`);
  };

  const handleDeleteSdmLog = async (entry: WaterLogEntry) => {
    if (!entry.id) return;
    await deleteWaterLog(entry.id);
    setToast(`${entry.notes?.slice(4)} entry deleted`);
  };

  const handleSaveExercise = async () => {
    const calories = Number(exerciseCalories);
    if (!exerciseName.trim() || !Number.isFinite(calories) || calories <= 0) { setExerciseError('Enter an activity name and calories greater than zero.'); return; }
    if (editingExerciseId !== null) await updateExerciseLog(editingExerciseId, { name: exerciseName.trim(), caloriesBurned: calories });
    else await addExerciseLog({ name: exerciseName.trim(), caloriesBurned: calories, dateKey, loggedAt: new Date().toISOString() });
    setExerciseLogs(await getExerciseLogsByDate(dateKey));
    setExerciseName(''); setExerciseCalories(''); setExerciseError(null); setShowExerciseForm(false); setEditingExerciseId(null);
    setToast(editingExerciseId !== null ? 'Exercise updated' : 'Exercise logged');
  };

  // Edit existing food log entry
  const openEditEntry = (entry: FoodLogEntry) => {
    setEditEntry(entry);
    setEditQuantity(String(entry.quantity));
    setEditNotes(entry.notes ?? '');
    setEditError(null);
  };

  const handleEditEntrySave = async () => {
    if (!editEntry) return;
    const err = validateQuantity(editQuantity);
    if (err) { setEditError(err); return; }
    const qty = Number(editQuantity);
    // Find the original food item to recalculate snapshot
    const food = foodItems.find(f => f.id === editEntry.foodItemId);
    if (food?.isTemp) {
      // Temp entries keep their custom nutrient values on the log snapshot;
      // the shared Temp Food library item has no nutrient values to recalculate.
      await updateFoodLog(editEntry.id!, { notes: editNotes.trim() || null });
    } else if (food) {
      const snapshot = food.parentFoodId != null
        ? {
            calorieSnapshot: food.calories === null ? null : food.calories * qty,
            proteinSnapshot: food.protein === null ? null : food.protein * qty,
            carbohydrateSnapshot: food.carbohydrates === null ? null : food.carbohydrates * qty,
            fatSnapshot: food.fat === null ? null : food.fat * qty,
            fibreSnapshot: food.fibre === null ? null : food.fibre * qty,
            sugarSnapshot: food.sugar === null ? null : food.sugar * qty,
            addedSugarsSnapshot: food.addedSugars == null ? null : food.addedSugars * qty,
            saturatedFatSnapshot: food.saturatedFat === null ? null : food.saturatedFat * qty,
            transFatSnapshot: food.transFat == null ? null : food.transFat * qty,
            cholesterolSnapshot: food.cholesterol == null ? null : food.cholesterol * qty,
            sodiumSnapshot: food.sodium == null ? null : food.sodium * qty,
            calciumSnapshot: food.calcium == null ? null : food.calcium * qty,
          }
        : buildLogSnapshot(food, qty);
      const fluidAmountMl = food.foodType === 'liquid'
        ? food.parentFoodId != null ? (food.childMultiplier ?? 1) * 100 * qty : food.measurementType === 'millilitres' ? qty : 0
        : 0;
      await updateFoodLog(editEntry.id!, {
        quantity: qty,
        ...snapshot,
        fluidAmountMl,
        notes: editNotes.trim() || null,
      });
    } else {
      // Food item was deactivated — just update quantity/notes, keep old snapshots
      await updateFoodLog(editEntry.id!, {
        quantity: qty,
        notes: editNotes.trim() || null,
      });
    }
    setToast('Entry updated');
    setEditEntry(null);
  };

  const handleCreateFood = async (data: Omit<FoodItem, 'id' | 'createdAt' | 'updatedAt'>) => {
    if (editFoodItem?.id) {
      await updateFoodItem(editFoodItem.id, data);
      setToast('Food item updated');
    } else {
      await addFoodItem(data);
      setToast('Food item added to library');
    }
  };

  const handleRemoveFoodItem = async () => {
    if (!removeFoodItem?.id) return;
    await deactivateFoodItem(removeFoodItem.id);
    setToast('Food item removed from active library');
    setRemoveFoodItem(null);
  };

  // Weight prompt from reminder
  const handleSavePromptWeight = async () => {
    const err = validateWeight(promptWeight);
    if (err) { setPromptWeightError(err); return; }
    const { addWeightEntry } = await import('../repositories/weightEntries');
    const { updateProfile } = await import('../repositories/profile');
    const wt = Number(promptWeight);
    await addWeightEntry({ weightKg: wt, dateKey: getTodayKey(), loggedAt: new Date().toISOString() });
    await updateProfile({ currentWeightKg: wt });
    setShowWeightPrompt(false);
    setPromptWeight('');
    setPromptWeightError(null);
    setToast('Weight recorded');
  };

  // Bell reminder actions
  const handleReminderClick = (reminder: typeof reminders[number]) => {
    setShowBellMenu(false);
    dismissReminder(reminder);
    if (reminder.type === 'weight') {
      setShowWeightPrompt(true);
      setPromptWeight('');
      setPromptWeightError(null);
    } else if (reminder.type === 'weekly-report') {
      loadWeeklyReport();
      setShowWeeklyReport(true);
    }
  };

  if (loading) {
    return <div className="text-center text-text-secondary py-20">Loading...</div>;
  }

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0"><h1 className="text-xl font-bold text-text-primary">Dashboard</h1><AppExpiryCountdown /></div>
        <div className="ml-auto flex items-center gap-2">
          <div className="relative" ref={bellMenuRef}>
            <button
              type="button"
              className={`btn btn-sm border ${isToday ? 'btn-secondary' : 'border-[#F29A9A] bg-[#F29A9A]/10 text-[#F29A9A]'}`}
              onClick={() => setShowDateMenu(value => !value)}
              aria-label="Choose a day from the last 7 days"
              aria-expanded={showDateMenu}
              title={isToday ? 'Today' : 'Past day selected — returns to today in 5 minutes'}
            >
              <Calendar size={15} />
              {new Date(`${dateKey}T12:00:00`).toLocaleDateString('en-GB', { day: '2-digit', month: 'short' })}
            </button>
            {showDateMenu && <div className="absolute right-0 top-full mt-2 w-56 rounded-xl border border-border bg-bg-secondary p-1.5 shadow-xl z-[110]">
              <p className="px-2 py-1.5 text-xs font-medium text-text-secondary">Choose a day</p>
              {selectableDateKeys.map((dayKey, offset) => <button
                key={dayKey}
                type="button"
                className={`w-full rounded-lg px-2.5 py-2 text-left text-sm flex items-center justify-between ${dayKey === dateKey ? isToday ? 'bg-accent-primary/15 text-accent-primary' : 'bg-[#F29A9A]/15 text-[#F29A9A]' : 'text-text-primary hover:bg-bg-elevated'}`}
                onClick={() => { setSelectedDate(dayKey === today ? null : dayKey); setShowDateMenu(false); }}
              >
                <span>{offset === 0 ? 'Today' : new Date(`${dayKey}T12:00:00`).toLocaleDateString('en-GB', { weekday: 'short', day: '2-digit', month: 'short' })}</span>
                <span className="text-xs opacity-75">{new Date(`${dayKey}T12:00:00`).toLocaleDateString('en-GB', { day: '2-digit', month: 'short' })}</span>
              </button>)}
            </div>}
          </div>
          <div className="relative">
            <button
              className="btn btn-ghost btn-sm relative"
              onClick={() => setShowBellMenu(!showBellMenu)}
              aria-label="Reminders"
            >
              <Bell size={18} />
              {reminders.length > 0 && (
                <span className="absolute -top-0.5 -right-0.5 w-4 h-4 bg-danger rounded-full text-[10px] font-bold flex items-center justify-center text-white">
                  {reminders.length}
                </span>
              )}
            </button>
            {showBellMenu && (
              <div className="fixed right-4 top-20 w-64 max-w-[calc(100vw-2rem)] bg-bg-secondary border border-border rounded-xl shadow-lg z-[100] py-1">
                {reminders.length === 0 ? (
                  <div className="px-3 py-4 text-center">
                    <p className="text-xs text-text-secondary">No reminders right now</p>
                    <button className="btn btn-ghost btn-sm text-xs mt-2" onClick={() => { loadWeeklyReport(); setShowWeeklyReport(true); setShowBellMenu(false); }}>
                      View weekly report
                    </button>
                  </div>
                ) : (
                  reminders.map(r => (
                    <button
                      key={r.id}
                      className="w-full text-left px-3 py-2.5 hover:bg-bg-elevated transition-colors flex items-start gap-2"
                      onClick={() => handleReminderClick(r)}
                    >
                      {r.type === 'weight' ? <Scale size={14} className="text-accent-primary mt-0.5 shrink-0" /> : <Calendar size={14} className="text-accent-secondary mt-0.5 shrink-0" />}
                      <div>
                        <p className="text-sm font-medium text-text-primary">{r.title}</p>
                        <p className="text-xs text-text-secondary">{r.message}</p>
                      </div>
                    </button>
                  ))
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {isToday && <TabletReminder today={today} />}

      {/* Nutrition Overview */}
      <div className="card card-violet glow-purple">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <Utensils size={18} className="text-accent-primary" />
            <span className="text-sm font-medium text-text-secondary">Nutrition Overview</span>
          </div>
          <span className="text-xs font-medium px-2 py-0.5 rounded-full" style={{ color: statusColor, background: `${statusColor}15` }}>
            {statusLabel}
          </span>
        </div>
        <div className="flex items-end justify-between mb-3">
          <div>
            <button type="button" className="text-left" onClick={() => setSelectedNutrientDetail('calories')} aria-label="Show calorie breakdown"><span className="text-3xl font-bold" style={{ color: statusColor }}>{roundDisplay(totalCalories)}</span></button>
            <span className="text-text-secondary text-sm ml-1">kcal</span>
          </div>
          {target > 0 && (
            <div className="text-right text-sm">
              <span className="text-text-secondary">
                {overTarget ? `${roundDisplay(remaining)} kcal above` : `${roundDisplay(remaining)} kcal left`}
              </span>
              <div className="text-xs text-text-secondary">of {target} kcal target</div>
            </div>
          )}
        </div>
        {target > 0 ? (
          <div>
            <div className="progress-bar">
              <div className="progress-fill" style={{ width: `${Math.min(progress, 100)}%`, background: statusColor }} />
            </div>
            <p className="text-xs text-text-secondary mt-1.5">{roundDisplay(progress)}% of daily target</p>
          </div>
        ) : (
          <p className="text-sm text-warning-yellow">{profile?.age && profile?.heightCm && profile?.currentWeightKg && profile.sex !== 'male' && profile.sex !== 'female' ? 'Add sex in Profile & Settings to calculate your calorie target.' : 'Add age, sex, height, and weight in Profile & Settings to calculate your calorie target.'}</p>
        )}
        {maintenance !== null && <div className="mt-2 inline-flex items-center rounded-lg border border-warning-yellow/40 bg-warning-yellow/10 px-2.5 py-1 text-xs font-semibold text-warning-yellow">Maintenance calories: {maintenance} kcal</div>}

        {/* Inline nutrient breakdown */}
        {(
          <div className="grid grid-cols-3 gap-2 mt-4 pt-3 border-t border-border">
            <button type="button" onClick={() => setSelectedNutrientDetail('fluids')} className="min-w-0 rounded-xl border border-border/80 bg-bg-elevated/70 px-2 py-2.5 text-center active:bg-bg-secondary">
              <p className="text-xs text-text-secondary">Total fluids</p>
              <p className="mt-1 whitespace-nowrap text-sm font-semibold text-accent-secondary">{totalFluidMl >= 1000 ? `${Number((totalFluidMl / 1000).toFixed(1))} L` : `${totalFluidMl} ml`}</p>
            </button>
            {nutrients && ([
              { label: 'Protein', key: 'protein' as const, val: nutrients.protein, target: 90 },
              { label: 'Carbohydrates', key: 'carbohydrates' as const, val: nutrients.carbohydrates, target: 150 },
              { label: 'Total Sugars', key: 'sugar' as const, val: nutrients.sugar, target: 30 },
              { label: 'Added Sugars', key: 'addedSugars' as const, val: nutrients.addedSugars, target: null },
              { label: 'Fat', key: 'fat' as const, val: nutrients.fat, target: 45 },
              { label: 'Saturated Fat', key: 'saturatedFat' as const, val: nutrients.saturatedFat, target: 10 },
              { label: 'Trans Fat', key: 'transFat' as const, val: nutrients.transFat, target: 0 },
              { label: 'Fibre', key: 'fibre' as const, val: nutrients.fibre, target: 25 },
              { label: 'Cholesterol', key: 'cholesterol' as const, val: nutrients.cholesterol, target: 300 },
              { label: 'Sodium', key: 'sodium' as const, val: nutrients.sodium, target: 2300 },
              { label: 'Calcium', key: 'calcium' as const, val: nutrients.calcium, target: adultMaleCalciumTarget },
            ] as const).map(n => (
              <button type="button" key={n.label} onClick={() => setSelectedNutrientDetail(n.key)} className="min-w-0 rounded-xl border border-border/80 bg-bg-elevated/70 px-2 py-2.5 text-center active:bg-bg-secondary">
                <p className="truncate text-xs text-text-secondary">{n.label}</p>
                <p className="mt-1 whitespace-nowrap text-sm font-semibold">
                  <span style={{ color: getNutrientColor(n.key, n.val.total) }}>{roundDisplay(n.val.total)}</span>
                  <span className="text-text-primary">{n.target !== null ? `/${n.target} ` : ' '}{getNutrientUnit(n.key)}</span>
                </p>
                {n.key === 'calcium' && <p className="text-[10px] text-text-secondary">{olderAdultCalciumReference ? 'Men 71+' : 'Men 19–70'}</p>}
                {n.val.isPartial && n.val.count > 0 && <p className="text-[10px] text-warning-yellow">partial</p>}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="card card-amber space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2"><Dumbbell size={16} className="text-warning-orange" /><span className="text-sm font-medium text-text-primary">Exercise calories</span></div>
          <span className="text-xs text-text-secondary">+{exerciseTotal} kcal to today’s target</span>
        </div>
        <button className="btn btn-secondary btn-sm" onClick={() => setShowExerciseForm(value => !value)} disabled={!editable}><Plus size={14} /> Log exercise</button>
        {showExerciseForm && <div className="grid grid-cols-1 sm:grid-cols-[1fr_9rem_auto_auto] gap-2 items-end">
          <div><label className="block text-xs text-text-secondary mb-1">Activity</label><input className="input" value={exerciseName} onChange={e => setExerciseName(e.target.value)} placeholder="Cycling, gym, walking…" /></div>
          <div><label className="block text-xs text-text-secondary mb-1">Calories</label><input className="input" type="number" min="1" value={exerciseCalories} onChange={e => setExerciseCalories(e.target.value)} placeholder="200" /></div>
          <button className="btn btn-primary" onClick={handleSaveExercise}>Save</button><button className="btn btn-secondary" onClick={() => { setShowExerciseForm(false); setEditingExerciseId(null); setExerciseName(''); setExerciseCalories(''); }}>Cancel</button>
        </div>}
        {exerciseError && <p className="text-xs text-danger">{exerciseError}</p>}
        {exerciseLogs.map(log => <div key={log.id} className="flex items-center justify-between text-sm bg-bg-elevated rounded-lg px-3 py-2">
          <span>{log.name}</span><span className="flex items-center gap-2"><span>{log.caloriesBurned} kcal</span><button className="btn-ghost p-1" onClick={() => { setEditingExerciseId(log.id!); setExerciseName(log.name); setExerciseCalories(String(log.caloriesBurned)); setShowExerciseForm(true); }} disabled={!editable} aria-label="Edit exercise"><Pencil size={13} /></button><button className="btn-ghost p-1 text-danger" onClick={async () => { await deleteExerciseLog(log.id!); setExerciseLogs(await getExerciseLogsByDate(dateKey)); }} disabled={!editable} aria-label="Delete exercise"><Trash2 size={13} /></button></span>
        </div>)}
        {maintenance !== null && <p className="text-xs text-text-secondary">Maintenance: {maintenance} kcal · Goal deficit: {roundDisplay((profile?.weightLossGoalKgPerWeek ?? 0.5) * 7700 / 7)} kcal/day</p>}
      </div>

      {/* Water — compact card */}
      <div className="card card-teal">
        <div className="flex items-center justify-between mb-2">
          <div className="flex items-center gap-2">
            <Droplets size={16} className="text-accent-secondary" />
            <span className="text-sm font-medium text-text-secondary">Water</span>
          </div>
          <span className="text-xs font-medium text-accent-secondary">{totalWaterMl} / {waterTarget} ml</span>
        </div>
        <div className="progress-bar mb-2.5" style={{ height: 6 }}>
          <div className="progress-fill" style={{ width: `${Math.min(waterProgress, 100)}%`, background: 'var(--color-accent-secondary)', height: 6 }} />
        </div>
        <div className="grid grid-cols-5 gap-1">
          {[250, 500, 900, 1000].map(amt => (
            <button key={amt} className="water-btn min-w-0 whitespace-nowrap" style={{ padding: '0.375rem 0.125rem', fontSize: '0.625rem' }} onClick={() => handleAddWater(amt)} disabled={!editable}>+{amt}</button>
          ))}
          <button className="water-btn min-w-0 whitespace-nowrap" style={{ padding: '0.375rem 0.125rem', fontSize: '0.625rem' }} onClick={() => { setShowWaterCustom(true); setEditWater(null); setCustomWater(''); setWaterError(null); }} disabled={!editable}>Custom</button>
        </div>
        <div aria-label="Daily S, D, and M counts" role="group" className="mt-2 grid grid-cols-3 gap-2 rounded-lg border border-border/70 bg-bg-elevated/60 p-1.5">
          {SDM_METRICS.map(letter => {
            const count = waterLogs.filter(log => log.dateKey === dateKey && log.notes === `SDM:${letter}`).length;
            return (
              <button key={letter} type="button" onClick={() => void handleSdmLog(letter)} disabled={!editable} className="rounded-md py-1 text-xs font-semibold text-text-primary active:bg-accent-primary/20">
                {letter} <span className="text-text-secondary">{count}</span>
              </button>
            );
          })}
        </div>
        <SdmStreaks today={today} />
        {waterLogs.length > 0 && (
          <div className="mt-2 space-y-0.5">
            {waterLogs.filter(w => !w.notes?.startsWith('SDM:')).map(w => (
              <div key={w.id} className="flex items-center justify-between py-0.5 px-1 rounded text-xs">
                <span className="text-text-primary">{w.amountMl} ml</span>
                <div className="flex gap-0.5">
                  <button className="btn-ghost p-0.5 rounded" onClick={() => { setEditWater(w); setCustomWater(String(w.amountMl)); setShowWaterCustom(true); setWaterError(null); }} aria-label="Edit" disabled={!editable}><Pencil size={12} /></button>
                  <button className="btn-ghost p-0.5 rounded text-danger" onClick={() => setDeleteConfirm({ type: 'water', id: w.id! })} aria-label="Delete" disabled={!editable}><Trash2 size={12} /></button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* ─── Food Items (inline library) ─── */}
      <div className="card card-blue">
        <div className="mb-4 flex flex-col gap-3">
          <div className="flex items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-2">
            <Utensils size={18} className="text-accent-primary shrink-0" />
              <span className="text-sm font-medium text-text-secondary">Food Items</span>
              <span className="text-xs text-text-secondary shrink-0">({count} / 300)</span>
            </div>
            <button className={`btn btn-sm shrink-0 ${showEditToggle ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setShowEditToggle(value => !value)}>{showEditToggle ? 'Done' : 'Edit'}</button>
          </div>
          <div className={showEditToggle ? 'min-w-0' : 'grid grid-cols-[minmax(0,1fr)_auto] gap-2'}>
            <div className="relative min-w-0">
              <Search size={13} className="absolute left-2 top-1/2 -translate-y-1/2 text-text-secondary pointer-events-none" />
              <input
                className="input h-9 w-full min-w-0 py-1 text-sm"
                style={{ paddingLeft: '1.75rem' }}
                placeholder="Search..."
                value={foodSearch}
                onChange={e => setFoodSearch(e.target.value)}
              />
            </div>
            {!showEditToggle && <button className="btn btn-primary btn-sm min-h-9 shrink-0 whitespace-nowrap px-3" onClick={() => { setEditFoodItem(null); setShowCreateFood(true); }}>
              <Plus size={14} /> Add Food
            </button>}
          </div>
          {showEditToggle && <div className="grid grid-cols-2 gap-2">
            <FoodImportButton
              className="w-full justify-center"
              allItems={allItems}
              count={count}
              addFoodItem={addFoodItem}
              updateFoodItem={updateFoodItem}
              onComplete={reloadFoodItems}
            />
            <button className="btn btn-primary btn-sm min-h-9 w-full justify-center whitespace-nowrap px-3" onClick={() => { setEditFoodItem(null); setShowCreateFood(true); }}>
              <Plus size={14} /> Add Food
            </button>
          </div>}
        </div>

        {nonWaterFoods.length === 0 ? (
          <EmptyState
            icon={<Utensils size={36} />}
            title="No food items yet"
            description="Add your first food item to start logging meals."
            action={
              <button className="btn btn-primary btn-sm" onClick={() => { setEditFoodItem(null); setShowCreateFood(true); }}>
                <Plus size={14} /> Add Food Item
              </button>
            }
          />
        ) : (
        <>{!showEditToggle && <button className="mb-3 flex w-full items-center justify-between rounded-xl border border-amber-300/35 bg-gradient-to-r from-amber-400/20 via-orange-400/10 to-transparent px-3 py-2.5 text-left" onClick={() => setShowTempFood(true)} disabled={!editable}>
          <span><span className="block text-sm font-semibold text-text-primary">Temp Food</span><span className="text-xs text-text-secondary">Tap to enter this day’s nutrition</span></span><span className="rounded-md bg-amber-300/20 px-1.5 py-0.5 text-[9px] font-bold tracking-wider text-amber-200">TEMP</span>
        </button>}<div className="mb-3 rounded-xl border border-dashed border-accent-primary/50 bg-accent-primary/5 p-3">
          <button className="w-full text-left" onClick={() => { setEditMeal(null); setShowMealBuilder(true); }} disabled={showEditToggle || !editable}>
            <p className="text-sm font-semibold text-accent-primary">＋ Create your own</p>
            <p className="mt-0.5 text-xs text-text-secondary">Combine foods into a meal with calculated nutrients</p>
          </button>
        </div>
        <div className="max-h-64 overflow-y-auto space-y-3">
            {foodGroups.map(({ parent, children }) => (
              <div key={parent.id} className="space-y-2">
                <div className={`flex items-center justify-between gap-3 rounded-xl border px-3 py-2.5 shadow-sm ${parent.isTemp ? 'border-amber-300/35 bg-gradient-to-r from-amber-400/20 via-orange-400/10 to-transparent shadow-amber-950/20' : 'border-violet-300/25 bg-gradient-to-r from-violet-400/15 via-blue-400/10 to-transparent shadow-violet-950/20'}`}>
                  <div className="flex min-w-0 flex-1 items-start gap-2.5">
                    <span className={`mt-0.5 shrink-0 rounded-md px-1.5 py-0.5 text-[9px] font-bold tracking-wider ${parent.isTemp ? 'bg-amber-300/20 text-amber-200' : 'bg-violet-300/15 text-violet-200'}`}>{parent.isTemp ? 'TEMP' : 'PARENT'}</span>
                    <div className="min-w-0">
                      <button className={`truncate text-left text-sm font-semibold ${parent.recipeIngredients ? 'text-accent-primary underline-offset-2 active:underline' : 'text-text-primary'}`} onClick={() => {
                        if (parent.recipeIngredients) { setEditMeal(parent); setShowMealBuilder(true); }
                      }}>{parent.name}</button>
                      <p className="text-xs text-text-secondary">{parent.isTemp ? 'One-time food' : `${parent.calories !== null ? `${roundDisplay(parent.calories)} kcal` : 'Cal unknown'} · ${getNutrientBasis(parent.measurementType)}`}</p>
                    </div>
                  </div>
                  {showEditToggle ? <div className="ml-2 flex items-center gap-1">
                    {!parent.isTemp && <>
                      <button className="btn-ghost p-1.5 rounded-lg" onClick={() => parent.recipeIngredients ? (setEditMeal(parent), setShowMealBuilder(true)) : (setEditFoodItem(parent), setShowCreateFood(true))} aria-label={`Edit ${parent.name}`}><Pencil size={15} /></button>
                      <button className="btn-ghost p-1.5 rounded-lg" onClick={() => setChildFoodParent(parent)} aria-label={`Duplicate ${parent.name}`} title="Add child food"><Copy size={15} /></button>
                      <button className="btn-ghost p-1.5 rounded-lg text-danger" onClick={() => setRemoveFoodItem(parent)} aria-label={`Delete ${parent.name}`}><Trash2 size={15} /></button>
                    </>}
                  </div> : !parent.isTemp && children.length === 0 && <button className="w-8 h-8 flex items-center justify-center rounded-full bg-accent-primary/15 text-accent-primary" onClick={() => void handleQuickLog(parent)} aria-label={`Log ${parent.name}`} disabled={!editable}><PlusCircle size={18} /></button>}
                </div>
                {children.length > 0 && <div className="ml-4 space-y-2 border-l-2 border-teal-300/45 pl-3">
                  {children.map(child => <div key={child.id} className="relative flex items-center justify-between gap-3 rounded-xl border border-teal-300/20 bg-gradient-to-r from-teal-300/10 to-emerald-300/5 px-3 py-2.5 before:absolute before:-left-[15px] before:top-1/2 before:w-3 before:border-t-2 before:border-teal-300/55 before:content-['']">
                    <div className="flex min-w-0 flex-1 items-start gap-2">
                      <span className="mt-0.5 shrink-0 text-teal-300" aria-hidden="true">↳</span>
                      <div className="min-w-0"><p className="truncate text-sm font-medium text-text-primary">{child.name}</p><p className="text-xs text-teal-100/70">{child.calories !== null ? `${child.calories} kcal` : 'Cal unknown'} · per serving</p></div>
                    </div>
                    {showEditToggle ? <button className="btn-ghost shrink-0 rounded-lg p-1.5 text-danger" onClick={() => setRemoveFoodItem(child)} aria-label={`Delete ${child.name}`}><Trash2 size={15} /></button> : <button className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-teal-300/15 text-teal-200 ring-1 ring-teal-200/20" onClick={() => void handleQuickLog(child)} aria-label={`Log ${child.name}`} disabled={!editable}><PlusCircle size={18} /></button>}
                  </div>)}
                </div>}
              </div>
            ))}
            {foodGroups.length === 0 && foodSearch && (
              <p className="text-text-secondary text-sm text-center py-3">No items match "{foodSearch}"</p>
            )}
          </div></>
        )}
      </div>

      {/* ─── Today's Food Log ─── */}
      <div className="card card-amber">
        <div className="flex items-center gap-2 mb-3">
          <Calendar size={18} className="text-accent-primary" />
          <span className="text-sm font-medium text-text-secondary">Today's Log</span>
        </div>

        {foodLogs.length === 0 ? (
          <p className="text-text-secondary text-sm text-center py-4">No food logged yet. Tap + on a food item above to log it.</p>
        ) : (
          <div className="space-y-2">
            {foodLogs.map(log => {
              const logDate = new Date(log.loggedAt);
              const timeStr = logDate.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true });
              const dateStr = log.dateKey === dateKey && isToday ? timeStr : `${logDate.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} ${timeStr}`;
              return (
                <div key={log.id} className="flex items-center justify-between py-2 px-3 rounded-xl bg-bg-elevated hover:bg-bg-secondary/50 transition-colors">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <p className="text-sm font-medium text-text-primary truncate">{log.foodNameSnapshot}</p>
                      <span className="text-[11px] text-text-secondary shrink-0">{dateStr}</span>
                    </div>
                    <p className="text-xs text-text-secondary">
                      {log.quantity} {log.unit}
                      {log.calorieSnapshot !== null && ` • ${roundDisplay(log.calorieSnapshot)} kcal`}
                      {log.proteinSnapshot !== null && ` • ${roundProtein(log.proteinSnapshot)} g protein`}
                      {log.notes && ` • ${log.notes}`}
                    </p>
                  </div>
                  <div className="flex gap-1 ml-2 shrink-0">
                    <button className="btn-ghost p-1.5 rounded-lg" onClick={() => openEditEntry(log)} aria-label="Edit" disabled={!editable}><Pencil size={14} /></button>
                    <button className="btn-ghost p-1.5 rounded-lg text-danger" onClick={() => setDeleteConfirm({ type: 'food', id: log.id! })} aria-label="Delete" disabled={!editable}><Trash2 size={14} /></button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
        <div className="mt-4 border-t border-border/70 pt-4">
          <label htmlFor="daily-note" className="mb-2 block text-sm font-medium text-text-primary">Note for {isToday ? 'today' : formatDisplayDate(dateKey)}</label>
          <textarea
            id="daily-note"
            className="input min-h-20 resize-y"
            maxLength={500}
            placeholder="Add a note about this day…"
            value={dailyNote}
            onChange={event => setDailyNote(event.target.value)}
            disabled={!editable}
          />
          <div className="mt-2 flex items-center justify-between gap-3">
            <p className="text-xs text-text-secondary">Notes are kept for 7 days, then deleted.</p>
            <button className="btn btn-secondary btn-sm" onClick={() => void handleSaveDailyNote()} disabled={!editable || dailyNoteBusy}>
              {dailyNoteBusy ? 'Saving…' : 'Save note'}
            </button>
          </div>
        </div>
        {waterLogs.some(log => log.notes?.startsWith('SDM:')) && <div className="mt-4 border-t border-border/70 pt-3">
          <p className="mb-2 text-sm font-medium text-text-primary">S / D / M log</p>
          <div className="space-y-1">{waterLogs.filter(log => log.notes?.startsWith('SDM:')).map(log => <div key={log.id} className="flex items-center justify-between rounded-lg bg-bg-elevated px-3 py-2 text-sm">
            <span className="font-semibold text-text-primary">{log.notes?.slice(4)} <span className="ml-2 text-xs font-normal text-text-secondary">{new Date(log.loggedAt).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}</span></span>
            <button className="btn-ghost rounded-lg p-1.5 text-danger" onClick={() => void handleDeleteSdmLog(log)} aria-label={`Delete ${log.notes?.slice(4)} entry`} disabled={!editable}><Trash2 size={14} /></button>
          </div>)}</div>
        </div>}
      </div>

      {/* ═══ MODALS ═══ */}

      <ChildFoodModal parent={childFoodParent} onClose={() => setChildFoodParent(null)} onSave={async item => { await addFoodItem(item); }} />
      <TempFoodModal open={showTempFood} onClose={() => setShowTempFood(false)} onLog={handleTempLog} initialData={tempDraft} />
      <BuildMealModal open={showMealBuilder} onClose={() => { setShowMealBuilder(false); setEditMeal(null); }} items={foodItems} editItem={editMeal} onSave={handleBuildMealSave} />
      <Modal open={selectedNutrientDetail !== null} onClose={() => setSelectedNutrientDetail(null)} title={`${selectedNutrientDetail === 'fluids' ? 'Total Fluids' : selectedNutrientDetail === 'addedSugars' ? 'Added Sugars' : selectedNutrientDetail === 'sugar' ? 'Total Sugars' : selectedNutrientDetail === 'saturatedFat' ? 'Saturated Fat' : selectedNutrientDetail ? selectedNutrientDetail[0].toUpperCase() + selectedNutrientDetail.slice(1) : ''} breakdown`}>
        <div className="space-y-2">
          <p className="text-sm text-text-secondary">Entries that make up today’s total, highest contribution first.</p>
          {breakdownEntries.map(entry => <div key={entry.id} className="flex items-center justify-between gap-3 rounded-xl bg-bg-elevated px-3 py-2 text-sm"><span className="min-w-0 truncate">{entry.name}</span><span className="shrink-0 font-medium">{roundDisplay(entry.amount)} {entry.unit}</span></div>)}
          {selectedNutrientDetail !== null && (selectedNutrientDetail === 'fluids' ? totalFluidMl === 0 : !foodLogs.some(log => { const key = selectedNutrientDetail === 'calories' ? 'calorieSnapshot' : `${selectedNutrientDetail}Snapshot`; return (log as unknown as Record<string, unknown>)[key] != null; })) && <p className="py-4 text-center text-sm text-text-secondary">No recorded values for this day.</p>}
        </div>
      </Modal>

      {/* Edit food log entry modal */}
      <Modal
        open={editEntry !== null}
        onClose={() => setEditEntry(null)}
        title="Edit Entry"
      >
        {editEntry && (
          <div className="space-y-4">
            <div className="card-elevated card-blue">
              <p className="text-sm font-medium text-text-primary">{editEntry.foodNameSnapshot}</p>
              <p className="text-xs text-text-secondary mt-0.5">{editEntry.measurementType}</p>
            </div>

            <div>
              <label className="block text-sm text-text-secondary mb-1">
                Quantity ({editEntry.unit})
              </label>
              <input
                className="input"
                type="number"
                step="any"
                min="0.1"
                value={editQuantity}
                onChange={e => { setEditQuantity(e.target.value); setEditError(null); }}
                disabled={foodItems.some(food => food.id === editEntry.foodItemId && food.isTemp)}
                autoFocus
              />
              {foodItems.some(food => food.id === editEntry.foodItemId && food.isTemp) && <p className="text-xs text-text-secondary mt-1">Temp food nutrients are saved with this entry. You can edit its notes here.</p>}
              {editError && <p className="text-danger text-xs mt-1">{editError}</p>}
            </div>

            <div>
              <label className="block text-sm text-text-secondary mb-1">Notes (optional)</label>
              <input className="input" value={editNotes} onChange={e => setEditNotes(e.target.value)} placeholder="e.g. Breakfast" />
            </div>

            <div className="flex gap-3 justify-end pt-2">
              <button className="btn btn-secondary" onClick={() => setEditEntry(null)}>Cancel</button>
              <button className="btn btn-primary" onClick={handleEditEntrySave}>Update</button>
            </div>
          </div>
        )}
      </Modal>

      {/* Create / Edit food item modal */}
      <FoodFormModal
        open={showCreateFood}
        onClose={() => { setShowCreateFood(false); setEditFoodItem(null); }}
        onSave={handleCreateFood}
        editItem={editFoodItem}
      />

      <ConfirmDialog
        open={removeFoodItem !== null}
        onClose={() => setRemoveFoodItem(null)}
        onConfirm={handleRemoveFoodItem}
        title="Remove Food Item"
        message={`Remove “${removeFoodItem?.name}” from your active food library? Existing food logs will be kept, and you can restore this item from the Food Library's Inactive tab.`}
        confirmLabel="Remove"
        danger
      />

      {/* Water custom amount / edit */}
      <Modal
        open={showWaterCustom}
        onClose={() => { setShowWaterCustom(false); setEditWater(null); }}
        title={editWater ? 'Edit Water Entry' : 'Custom Water Amount'}
      >
        <div className="space-y-3">
          <div>
            <label className="block text-sm text-text-secondary mb-1">Amount (ml)</label>
            <input
              className="input"
              type="number"
              step="1"
              min="1"
              value={customWater}
              onChange={e => { setCustomWater(e.target.value); setWaterError(null); }}
              autoFocus
            />
            {waterError && <p className="text-danger text-xs mt-1">{waterError}</p>}
          </div>
          <div className="flex gap-3 justify-end">
            <button className="btn btn-secondary" onClick={() => { setShowWaterCustom(false); setEditWater(null); }}>Cancel</button>
            <button className="btn btn-primary" onClick={editWater ? handleEditWaterSave : handleCustomWater}>
              {editWater ? 'Update' : 'Add Water'}
            </button>
          </div>
        </div>
      </Modal>

      <ConfirmDialog
        open={deleteConfirm !== null}
        onClose={() => setDeleteConfirm(null)}
        onConfirm={handleDeleteConfirm}
        title="Delete Entry"
        message="Are you sure you want to delete this entry? This action cannot be undone."
        confirmLabel="Delete"
        danger
      />

      {/* Weight prompt from Monday reminder */}
      <Modal
        open={showWeightPrompt}
        onClose={() => setShowWeightPrompt(false)}
        title="Log Your Weight"
      >
        <div className="space-y-3">
          <p className="text-xs text-text-secondary">Record your weight for {formatDisplayDate(getTodayKey())}</p>
          <div>
            <label className="block text-sm text-text-secondary mb-1">Weight (kg)</label>
            <input
              className="input"
              type="number"
              step="0.1"
              min="1"
              value={promptWeight}
              onChange={e => { setPromptWeight(e.target.value); setPromptWeightError(null); }}
              autoFocus
            />
            {promptWeightError && <p className="text-danger text-xs mt-1">{promptWeightError}</p>}
          </div>
          <div className="flex gap-3 justify-end">
            <button className="btn btn-secondary" onClick={() => setShowWeightPrompt(false)}>Cancel</button>
            <button className="btn btn-primary" onClick={handleSavePromptWeight}>Save Weight</button>
          </div>
        </div>
      </Modal>

      {/* Weekly report modal */}
      <WeeklyReportModal
        open={showWeeklyReport}
        onClose={() => setShowWeeklyReport(false)}
        report={weeklyReport}
        loading={loadingReport}
      />

      {toast && <Toast message={toast} onClose={() => setToast(null)} />}
    </div>
  );
}
