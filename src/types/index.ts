// ─── Measurement Types ───────────────────────────────────────────────
export type MeasurementType = 'quantity' | 'grams' | 'millilitres';
export type FoodType = 'solid' | 'liquid';

// ─── Food Item ───────────────────────────────────────────────────────
export interface FoodItem {
  id?: number;
  name: string;
  foodType?: FoodType;
  parentFoodId?: number | null;
  childMultiplier?: number | null;
  childNameSuffix?: string | null;
  isTemp?: boolean;
  isDeleted?: boolean;
  deletedOn?: string | null;
  measurementType: MeasurementType;
  calories: number | null;
  protein: number | null;
  carbohydrates: number | null;
  fat: number | null;
  fibre: number | null;
  sugar: number | null;
  addedSugars?: number | null;
  saturatedFat: number | null;
  transFat?: number | null;
  cholesterol?: number | null;
  sodium?: number | null;
  calcium?: number | null;
  recipeIngredients?: Array<{ foodItemId: number; quantity: number }>;
  defaultServingWeightGrams: number | null;
  isWater: boolean;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

// ─── Food Log Entry ──────────────────────────────────────────────────
export interface FoodLogEntry {
  id?: number;
  foodItemId: number;
  foodNameSnapshot: string;
  measurementType: MeasurementType;
  quantity: number;
  unit: string;
  calorieSnapshot: number | null;
  proteinSnapshot: number | null;
  carbohydrateSnapshot: number | null;
  fatSnapshot: number | null;
  fibreSnapshot: number | null;
  sugarSnapshot: number | null;
  addedSugarsSnapshot?: number | null;
  saturatedFatSnapshot: number | null;
  transFatSnapshot?: number | null;
  cholesterolSnapshot?: number | null;
  sodiumSnapshot?: number | null;
  calciumSnapshot?: number | null;
  dateKey: string;
  loggedAt: string;
  updatedAt?: string;
  notes: string | null;
  fluidAmountMl?: number;
  tempFoodData?: string;
}

export interface ExerciseLogEntry {
  id?: number;
  name: string;
  caloriesBurned: number;
  dateKey: string;
  loggedAt: string;
  updatedAt?: string;
}

export interface DailyNote {
  dateKey: string;
  note: string;
  perfect?: boolean;
  updatedAt: string;
}

// ─── Water Log Entry ─────────────────────────────────────────────────
export interface WaterLogEntry {
  id?: number;
  amountMl: number;
  dateKey: string;
  loggedAt: string;
  updatedAt?: string;
  notes: string | null;
}

// ─── User Profile ────────────────────────────────────────────────────
export interface UserProfile {
  id?: number;
  age: number | null;
  sex: 'male' | 'female' | 'prefer-not-to-say' | null;
  heightCm: number | null;
  currentWeightKg: number | null;
  targetWeightKg: number | null;
  dailyCalorieTarget: number;
  dailyWaterTargetMl: number;
  weightLossGoalKgPerWeek?: number;
  calorieTolerance: number;
  orangeThresholdPercentage: number;
  personalInfoUpdatedAt?: string;
  targetsUpdatedAt?: string;
  personalNotes?: string;
  importantDates?: ImportantDateEntry[];
  tabletLastDone?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ImportantDateEntry {
  item: string;
  lastDone: string;
  nextOn: string;
}

// ─── Weight Entry ────────────────────────────────────────────────────
export interface WeightEntry {
  id?: number;
  weightKg: number;
  dateKey: string;
  loggedAt: string;
}

// ─── Reminder ────────────────────────────────────────────────────────
export interface Reminder {
  time: string; // HH:mm
  enabled: boolean;
  label: string;
  frequency?: 'daily' | 'weekly' | 'monthly' | 'quarterly' | 'six-month' | 'yearly';
  dayOfWeek?: number;
  dayOfMonth?: number;
  month?: number;
  id?: string;
}

export interface ReminderSettings {
  id?: number;
  updatedAt?: string;
  enabled: boolean;
  reminders: Reminder[];
  lastNotificationDate: string | null;
  lastNotificationTime: string | null;
}

// ─── Calorie Status ──────────────────────────────────────────────────
export type CalorieStatus = 'neutral' | 'below' | 'on-track' | 'above' | 'danger';

// ─── Nutrient Aggregation ────────────────────────────────────────────
export interface NutrientAggregate {
  total: number;
  count: number;       // entries with known values
  totalEntries: number; // all entries
  isPartial: boolean;
}

export interface DailyNutrients {
  calories: NutrientAggregate;
  protein: NutrientAggregate;
  carbohydrates: NutrientAggregate;
  fat: NutrientAggregate;
  fibre: NutrientAggregate;
  sugar: NutrientAggregate;
  addedSugars: NutrientAggregate;
  saturatedFat: NutrientAggregate;
  transFat: NutrientAggregate;
  cholesterol: NutrientAggregate;
  sodium: NutrientAggregate;
  calcium: NutrientAggregate;
}

// ─── Export Schema ───────────────────────────────────────────────────
export interface ExportData {
  schemaVersion: number;
  exportedAt: string;
  foodItems: FoodItem[];
  foodLogs: FoodLogEntry[];
  waterLogs: WaterLogEntry[];
  profile: UserProfile | null;
  weightEntries: WeightEntry[];
  reminderSettings: ReminderSettings | null;
  exerciseLogs?: ExerciseLogEntry[];
  dailyNotes?: DailyNote[];
}
