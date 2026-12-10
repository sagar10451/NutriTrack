import type { FoodItem, MeasurementType, NutrientAggregate, DailyNutrients, FoodLogEntry, CalorieStatus } from '../types';

// ─── Nutrient keys on FoodItem ───────────────────────────────────────
const NUTRIENT_KEYS = ['calories', 'protein', 'carbohydrates', 'fat', 'fibre', 'sugar', 'addedSugars', 'saturatedFat', 'transFat', 'cholesterol', 'sodium', 'calcium'] as const;
export type NutrientKey = typeof NUTRIENT_KEYS[number];

const SNAPSHOT_MAP = {
  calories: 'calorieSnapshot',
  protein: 'proteinSnapshot',
  carbohydrates: 'carbohydrateSnapshot',
  fat: 'fatSnapshot',
  fibre: 'fibreSnapshot',
  sugar: 'sugarSnapshot',
  addedSugars: 'addedSugarsSnapshot',
  saturatedFat: 'saturatedFatSnapshot',
  transFat: 'transFatSnapshot',
  cholesterol: 'cholesterolSnapshot',
  sodium: 'sodiumSnapshot',
  calcium: 'calciumSnapshot',
} as const satisfies Record<NutrientKey, keyof FoodLogEntry>;

export function getNutrientUnit(key: NutrientKey): 'kcal' | 'mg' | 'g' {
  if (key === 'calories') return 'kcal';
  return key === 'cholesterol' || key === 'sodium' || key === 'calcium' ? 'mg' : 'g';
}

// ─── Single nutrient calculation ─────────────────────────────────────
export function calculateNutrient(
  baseValue: number | null,
  quantity: number,
  measurementType: MeasurementType,
  _defaultServingWeightGrams?: number | null,
): number | null {
  if (baseValue === null) return null;
  if (quantity <= 0) return 0;

  switch (measurementType) {
    case 'grams':
      return quantity * baseValue / 100;
    case 'millilitres':
      return quantity * baseValue / 100;
    case 'quantity':
      // If item has per-100g values and a serving weight, convert
      // Otherwise treat baseValue as per-unit
      return quantity * baseValue;
    default:
      return null;
  }
}

// ─── Calculate all nutrients for a food + quantity ───────────────────
export function calculateAllNutrients(
  food: FoodItem,
  quantity: number,
): Record<NutrientKey, number | null> {
  const result = {} as Record<NutrientKey, number | null>;
  for (const key of NUTRIENT_KEYS) {
    result[key] = calculateNutrient(food[key] ?? null, quantity, food.measurementType, food.defaultServingWeightGrams);
  }
  return result;
}

// ─── Build a snapshot-ready log entry values ─────────────────────────
export function buildLogSnapshot(
  food: FoodItem,
  quantity: number,
): Pick<FoodLogEntry, 'calorieSnapshot' | 'proteinSnapshot' | 'carbohydrateSnapshot' | 'fatSnapshot' | 'fibreSnapshot' | 'sugarSnapshot' | 'addedSugarsSnapshot' | 'saturatedFatSnapshot' | 'transFatSnapshot' | 'cholesterolSnapshot' | 'sodiumSnapshot' | 'calciumSnapshot'> {
  const nutrients = calculateAllNutrients(food, quantity);
  return {
    calorieSnapshot: nutrients.calories,
    proteinSnapshot: nutrients.protein,
    carbohydrateSnapshot: nutrients.carbohydrates,
    fatSnapshot: nutrients.fat,
    fibreSnapshot: nutrients.fibre,
    sugarSnapshot: nutrients.sugar,
    addedSugarsSnapshot: nutrients.addedSugars,
    saturatedFatSnapshot: nutrients.saturatedFat,
    transFatSnapshot: nutrients.transFat,
    cholesterolSnapshot: nutrients.cholesterol,
    sodiumSnapshot: nutrients.sodium,
    calciumSnapshot: nutrients.calcium,
  };
}

// ─── Aggregate nutrients from log entries ────────────────────────────
function aggregateNutrient(entries: FoodLogEntry[], snapshotKey: keyof FoodLogEntry): NutrientAggregate {
  let total = 0;
  let count = 0;
  for (const entry of entries) {
    const val = entry[snapshotKey] as number | null;
    if (val !== null && val !== undefined) {
      total += val;
      count++;
    }
  }
  return {
    total,
    count,
    totalEntries: entries.length,
    isPartial: count > 0 && count < entries.length,
  };
}

export function aggregateDailyNutrients(entries: FoodLogEntry[]): DailyNutrients {
  return {
    calories: aggregateNutrient(entries, 'calorieSnapshot'),
    protein: aggregateNutrient(entries, 'proteinSnapshot'),
    carbohydrates: aggregateNutrient(entries, 'carbohydrateSnapshot'),
    fat: aggregateNutrient(entries, 'fatSnapshot'),
    fibre: aggregateNutrient(entries, 'fibreSnapshot'),
    sugar: aggregateNutrient(entries, 'sugarSnapshot'),
    addedSugars: aggregateNutrient(entries, 'addedSugarsSnapshot'),
    saturatedFat: aggregateNutrient(entries, 'saturatedFatSnapshot'),
    transFat: aggregateNutrient(entries, 'transFatSnapshot'),
    cholesterol: aggregateNutrient(entries, 'cholesterolSnapshot'),
    sodium: aggregateNutrient(entries, 'sodiumSnapshot'),
    calcium: aggregateNutrient(entries, 'calciumSnapshot'),
  };
}

// ─── Calorie status ──────────────────────────────────────────────────
export function getCalorieStatus(
  totalCalories: number,
  target: number,
  tolerance: number,
  orangeThresholdPct: number,
  hasEntries: boolean,
): CalorieStatus {
  if (!hasEntries) return 'neutral';
  if (target <= 0) return 'neutral';

  const lowerGreen = target - tolerance;
  const upperGreen = target + tolerance;
  const orangeLimit = target * orangeThresholdPct / 100;

  if (totalCalories < lowerGreen) return 'below';
  if (totalCalories <= upperGreen) return 'on-track';
  if (totalCalories <= orangeLimit) return 'above';
  return 'danger';
}

export function getStatusColor(status: CalorieStatus): string {
  switch (status) {
    case 'neutral': return '#A6B5C9';
    case 'below': return '#FFD166';
    case 'on-track': return '#52D99F';
    case 'above': return '#FF9E64';
    case 'danger': return '#FF667A';
  }
}

export function getStatusLabel(status: CalorieStatus): string {
  switch (status) {
    case 'neutral': return 'No entries yet';
    case 'below': return 'Below target';
    case 'on-track': return 'On track';
    case 'above': return 'Above target';
    case 'danger': return 'Well above target';
  }
}

// ─── BMI Calculation ─────────────────────────────────────────────────
export function calculateBMI(weightKg: number, heightCm: number): number | null {
  if (heightCm <= 0 || weightKg <= 0) return null;
  const heightM = heightCm / 100;
  return roundDisplay(weightKg / (heightM * heightM));
}

export function getBMICategory(bmi: number): string {
  if (bmi < 18.5) return 'Underweight';
  if (bmi < 25) return 'Normal';
  if (bmi < 30) return 'Overweight';
  return 'Obese';
}

export function calculateBMR(profile: { age: number | null; sex: string | null; heightCm: number | null }, weightKg: number): number | null {
  if (!profile.age || !profile.heightCm || weightKg <= 0 || (profile.sex !== 'male' && profile.sex !== 'female')) return null;
  const sexConstant = profile.sex === 'male' ? 5 : -161;
  return Math.round(10 * weightKg + 6.25 * profile.heightCm - 5 * profile.age + sexConstant);
}

export function calculateMaintenanceCalories(profile: { age: number | null; sex: string | null; heightCm: number | null }, weightKg: number): number | null {
  const bmr = calculateBMR(profile, weightKg);
  return bmr === null ? null : Math.round(bmr * 1.2);
}

export function calculateDailyCalorieTarget(maintenance: number, weeklyGoalKg: number, exerciseCalories = 0): number {
  return Math.max(0, Math.round(maintenance - (weeklyGoalKg * 7700 / 7) + exerciseCalories));
}

export function getNutrientColor(key: NutrientKey, value: number): string {
  if (key === 'protein') {
    if (value > 90) return '#52D99F';
    if (value >= 60) return '#52D99F';
    if (value >= 40) return '#FF9E64';
    return '#FF667A';
  }
  if (key === 'fibre') {
    if (value >= 20) return '#52D99F';
    if (value >= 10) return '#FF9E64';
    return '#FF667A';
  }
  const limits: Partial<Record<NutrientKey, number>> = {
    carbohydrates: 150, fat: 45, sugar: 30, saturatedFat: 10, transFat: 0, cholesterol: 300, sodium: 2300,
  };
  return value > (limits[key] ?? Infinity) ? '#FF667A' : '#52D99F';
}

export function isDateEditable(dateKey: string, todayKey = getTodayKey()): boolean {
  return dateKey >= addDays(todayKey, -7);
}

// ─── Rounding ────────────────────────────────────────────────────────
export function roundDisplay(value: number): number {
  return Math.round(value * 10) / 10;
}

export function roundProtein(value: number): string { return roundDisplay(value).toFixed(1); }

// ─── Unit label ──────────────────────────────────────────────────────
export function getUnitLabel(measurementType: MeasurementType): string {
  switch (measurementType) {
    case 'grams': return 'g';
    case 'millilitres': return 'ml';
    case 'quantity': return 'pcs';
  }
}

export function getNutrientBasis(measurementType: MeasurementType): string {
  switch (measurementType) {
    case 'grams': return 'per 100g';
    case 'millilitres': return 'per 100ml';
    case 'quantity': return 'per 1 piece';
  }
}

// ─── Date helpers ────────────────────────────────────────────────────
export function getTodayKey(): string {
  return formatDateKey(new Date());
}

export function formatDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function parseDateKey(dateKey: string): Date {
  const [y, m, d] = dateKey.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function formatDisplayDate(dateKey: string): string {
  const date = parseDateKey(dateKey);
  return date.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
}

export function formatAnalyticsDate(dateKey: string): string {
  const date = parseDateKey(dateKey);
  const day = String(date.getDate()).padStart(2, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const year = String(date.getFullYear()).slice(-2);
  const currentYear = new Date().getFullYear();
  return date.getFullYear() === currentYear ? `${day}/${month}` : `${day}/${month}/${year}`;
}

export function addDays(dateKey: string, days: number): string {
  const date = parseDateKey(dateKey);
  date.setDate(date.getDate() + days);
  return formatDateKey(date);
}

export function getDaysInRange(startKey: string, endKey: string): string[] {
  const days: string[] = [];
  let current = startKey;
  while (current <= endKey) {
    days.push(current);
    current = addDays(current, 1);
  }
  return days;
}

export { NUTRIENT_KEYS, SNAPSHOT_MAP };
