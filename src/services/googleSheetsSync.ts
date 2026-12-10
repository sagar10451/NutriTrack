import { Capacitor } from '@capacitor/core';
import { SocialLogin } from '@capgo/capacitor-social-login';
import { db, scheduleCloudSync } from '../db';
import type { DailyNote, ExerciseLogEntry, FoodItem, FoodLogEntry, UserProfile, WaterLogEntry, WeightEntry, ReminderSettings } from '../types';
import { loadSyncTombstones, mergeSyncTombstones, saveSyncTombstones, type SyncTombstones } from './syncMetadata';
import { addDays, getTodayKey } from '../utils/calculations';
import { mergeSyncedProfile } from '../utils/profileSync';

const GOOGLE_IOS_CLIENT_ID = '179527011420-aifppnm2qclncu9j714m4oqrkd3pd9ai.apps.googleusercontent.com';
const GOOGLE_SHEETS_SCOPE = 'https://www.googleapis.com/auth/drive.file';
const SPREADSHEET_NAME = 'NutriTrack Backup';
const SPREADSHEETS_API = 'https://sheets.googleapis.com/v4/spreadsheets';
const DRIVE_API = 'https://www.googleapis.com/drive/v3/files';
interface SheetsSnapshot {
  foodItems: FoodItem[];
  foodLogs: FoodLogEntry[];
  waterLogs: WaterLogEntry[];
  weightEntries: WeightEntry[];
  profile: UserProfile | null;
  reminderSettings: ReminderSettings | null;
  exerciseLogs: ExerciseLogEntry[];
  dailyNotes: DailyNote[];
  tombstones: SyncTombstones;
}

const TABLE_COLUMNS = {
  foodItems: ['id', 'name', 'foodType', 'parentFoodId', 'childMultiplier', 'childNameSuffix', 'isTemp', 'isDeleted', 'deletedOn', 'measurementType', 'calories', 'protein', 'carbohydrates', 'fat', 'fibre', 'sugar', 'addedSugars', 'saturatedFat', 'transFat', 'cholesterol', 'sodium', 'recipeIngredients', 'defaultServingWeightGrams', 'isWater', 'isActive', 'createdAt', 'updatedAt', 'calcium'],
  foodLogs: ['id', 'foodItemId', 'foodNameSnapshot', 'measurementType', 'quantity', 'unit', 'calorieSnapshot', 'proteinSnapshot', 'carbohydrateSnapshot', 'fatSnapshot', 'fibreSnapshot', 'sugarSnapshot', 'addedSugarsSnapshot', 'saturatedFatSnapshot', 'transFatSnapshot', 'cholesterolSnapshot', 'sodiumSnapshot', 'fluidAmountMl', 'tempFoodData', 'dateKey', 'loggedAt', 'updatedAt', 'notes', 'calciumSnapshot'],
  waterLogs: ['id', 'amountMl', 'dateKey', 'loggedAt', 'updatedAt', 'notes'],
  weightEntries: ['id', 'weightKg', 'dateKey', 'loggedAt'],
  profile: ['id', 'age', 'sex', 'heightCm', 'currentWeightKg', 'targetWeightKg', 'dailyCalorieTarget', 'dailyWaterTargetMl', 'weightLossGoalKgPerWeek', 'calorieTolerance', 'orangeThresholdPercentage', 'personalInfoUpdatedAt', 'targetsUpdatedAt', 'personalNotes', 'importantDates', 'createdAt', 'updatedAt', 'tabletLastDone'],
  reminderSettings: ['id', 'enabled', 'reminders', 'lastNotificationDate', 'lastNotificationTime'],
  exerciseLogs: ['id', 'name', 'caloriesBurned', 'dateKey', 'loggedAt', 'updatedAt'],
  dailyNotes: ['dateKey', 'note', 'perfect', 'updatedAt'],
} as const;

const TAB_NAMES = {
  foodItems: 'Food Items',
  foodLogs: 'Food Logs',
  waterLogs: 'Water Logs',
  weightEntries: 'Weight Records',
  profile: 'Profile',
  reminderSettings: 'Reminders',
  metadata: 'Sync Metadata',
  exerciseLogs: 'Exercise Logs',
  dailyNotes: 'Daily Notes',
} as const;

function headers(keys: readonly string[]): string[] {
  return [...keys];
}

function cellValue(value: unknown): string | number | boolean {
  if (value === null || value === undefined) return '';
  if (Array.isArray(value) || (typeof value === 'object')) return JSON.stringify(value);
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') return value;
  return String(value);
}

function rowsFor<T extends Record<string, unknown>>(keys: readonly string[], rows: T[]): (string | number | boolean)[][] {
  return [headers(keys), ...rows.map(row => keys.map(key => cellValue(row[key])))];
}

function parseRows<T>(values: unknown[][] | undefined, keys: readonly string[], jsonColumns: string[] = []): T[] {
  if (!values || values.length < 2) return [];
  const columnIndexes = new Map((values[0] ?? []).map((value, index) => [String(value), index]));
  const parsed: T[] = [];
  for (const row of values.slice(1)) {
    if (!row || row.every(value => value === '' || value === null || value === undefined)) continue;
    const record: Record<string, unknown> = {};
    for (const key of keys) {
      const value = row[columnIndexes.get(key) ?? -1];
      if (value === '' || value === undefined || value === null) {
        record[key] = null;
      } else if (jsonColumns.includes(key) && typeof value === 'string') {
        try { record[key] = JSON.parse(value); } catch { record[key] = value; }
      } else if (key === 'id' || key.endsWith('Id')) {
        const number = Number(value);
        record[key] = Number.isFinite(number) ? number : value;
      } else {
        record[key] = value;
      }
    }
    if ((record.id !== null && record.id !== undefined) || typeof record.dateKey === 'string') parsed.push(record as T);
  }
  return parsed;
}

function titleRange(title: string): string {
  return `'${title.replaceAll("'", "''")}'!A:${title === TAB_NAMES.foodItems ? 'AB' : 'Z'}`;
}

function titleCellRange(title: string): string {
  return `'${title.replaceAll("'", "''")}'!A1`;
}

async function getAccessToken(): Promise<string> {
  if (Capacitor.getPlatform() !== 'ios') {
    throw new Error('Google Sheets sync is currently available in the installed iPhone app.');
  }
  await SocialLogin.initialize({ google: { iOSClientId: GOOGLE_IOS_CLIENT_ID, mode: 'online' } });
  const login = await SocialLogin.login({
    provider: 'google',
    // Reuse the Google session on this device. Google may still ask once for
    // Drive access, but routine syncs should not force account selection.
    options: { scopes: [GOOGLE_SHEETS_SCOPE], forcePrompt: false },
  });
  if (login.result.responseType !== 'online') throw new Error('Google sign-in returned an unsupported login mode.');
  const token = login.result.accessToken?.token;
  if (!token) throw new Error('Google sign-in did not return permission to access your spreadsheet. Please try again and approve access.');
  return token;
}

async function googleRequest<T>(url: string, token: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      ...init.headers,
    },
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message = result?.error?.message ?? `Google API request failed (${response.status}).`;
    if (response.status === 403 && String(message).toLowerCase().includes('has not been used')) {
      throw new Error('Enable the Google Drive API in this Google Cloud project, then try Sync again.');
    }
    throw new Error(message);
  }
  return result as T;
}

interface DriveFile { id: string; name: string; modifiedTime?: string; }
async function findOrCreateSpreadsheet(token: string): Promise<string> {
  const query = encodeURIComponent(`name = '${SPREADSHEET_NAME}' and mimeType = 'application/vnd.google-apps.spreadsheet' and trashed = false`);
  const files = await googleRequest<{ files?: DriveFile[] }>(`${DRIVE_API}?q=${query}&spaces=drive&pageSize=100&orderBy=modifiedTime%20desc&fields=files(id,name,modifiedTime)`, token);
  const existing = files.files?.[0];
  if (existing) return existing.id;

  const created = await googleRequest<{ spreadsheetId: string }>(SPREADSHEETS_API, token, {
    method: 'POST',
    body: JSON.stringify({
      properties: { title: SPREADSHEET_NAME },
      sheets: Object.values(TAB_NAMES).map((title, index) => ({ properties: { sheetId: index + 1, title } })),
    }),
  });
  return created.spreadsheetId;
}

async function ensureRequiredTabs(token: string, spreadsheetId: string): Promise<void> {
  const book = await googleRequest<{ sheets?: { properties: { title: string; sheetId: number; gridProperties: { columnCount: number } } }[] }>(
    `${SPREADSHEETS_API}/${spreadsheetId}?fields=sheets(properties(title,sheetId,gridProperties(columnCount)))`, token,
  );
  const existing = new Map((book.sheets ?? []).map(({ properties }) => [properties.title, properties]));
  const minimumFoodColumns = TABLE_COLUMNS.foodItems.length;
  const requests = Object.values(TAB_NAMES).filter(title => !existing.has(title)).map(title => ({
    addSheet: { properties: { title, gridProperties: { columnCount: title === TAB_NAMES.foodItems ? minimumFoodColumns : 26 } } },
  }));
  const foodItems = existing.get(TAB_NAMES.foodItems);
  const extraColumns = foodItems ? minimumFoodColumns - foodItems.gridProperties.columnCount : 0;
  const widenFoodItems = foodItems && extraColumns > 0
    ? [{ appendDimension: { sheetId: foodItems.sheetId, dimension: 'COLUMNS', length: extraColumns } }]
    : [];
  if (requests.length || widenFoodItems.length) await googleRequest(`${SPREADSHEETS_API}/${spreadsheetId}:batchUpdate`, token, {
    method: 'POST', body: JSON.stringify({ requests: [...requests, ...widenFoodItems] }),
  });
}

async function readLocalSnapshot(): Promise<SheetsSnapshot> {
  const [foodItems, foodLogs, waterLogs, profiles, weightEntries, reminderSettings, exerciseLogs, dailyNotes] = await Promise.all([
    db.foodItems.toArray(), db.foodLogs.toArray(), db.waterLogs.toArray(), db.userProfile.toArray(), db.weightEntries.toArray(), db.reminderSettings.toArray(), db.exerciseLogs.toArray(), db.dailyNotes.toArray(),
  ]);
  return {
    foodItems,
    foodLogs,
    waterLogs,
    weightEntries,
    profile: profiles[0] ?? null,
    reminderSettings: reminderSettings[0] ?? null,
    exerciseLogs,
    dailyNotes: mergeDailyNotes(dailyNotes, []),
    tombstones: loadSyncTombstones(),
  };
}

function isFreshInstall(snapshot: SheetsSnapshot): boolean {
  const profileIsDefaults = !snapshot.profile || (
    snapshot.profile.age === null && snapshot.profile.sex === null && snapshot.profile.heightCm === null &&
    snapshot.profile.currentWeightKg === null && snapshot.profile.targetWeightKg === null &&
    snapshot.profile.dailyCalorieTarget === 1500 && snapshot.profile.dailyWaterTargetMl === 2500 &&
    snapshot.profile.calorieTolerance === 100 && snapshot.profile.orangeThresholdPercentage === 110 &&
    !snapshot.profile.personalNotes && !snapshot.profile.tabletLastDone &&
    !snapshot.profile.importantDates?.some(entry => entry.lastDone || entry.nextOn)
  );
  const remindersAreDefaults = !snapshot.reminderSettings || snapshot.reminderSettings.enabled === false;
  return snapshot.foodLogs.length === 0 && snapshot.waterLogs.length === 0 && snapshot.weightEntries.length === 0 &&
    snapshot.foodItems.every(item => item.isWater || item.isTemp === true) && profileIsDefaults && remindersAreDefaults && snapshot.exerciseLogs.length === 0 && !snapshot.dailyNotes.some(note => note.note || note.perfect);
}

function hasUserData(snapshot: SheetsSnapshot): boolean {
  return snapshot.foodItems.some(item => !item.isWater && item.isTemp !== true) || snapshot.foodLogs.length > 0 || snapshot.waterLogs.length > 0 ||
    snapshot.weightEntries.length > 0 || snapshot.exerciseLogs.length > 0 || snapshot.dailyNotes.some(note => note.note || note.perfect) || !!snapshot.profile || !!snapshot.reminderSettings;
}

function mergeRecords<T extends { id?: number; updatedAt?: string }>(local: T[], remote: T[], tombstones: number[]): T[] {
  const removed = new Set(tombstones);
  const merged = new Map<number, T>();
  // Local values win conflicts unless the sheet contains a newer timestamped edit.
  for (const item of remote) if (typeof item.id === 'number' && !removed.has(item.id)) merged.set(item.id, item);
  for (const item of local) {
    if (typeof item.id !== 'number' || removed.has(item.id)) continue;
    const previous = merged.get(item.id);
    if (!previous || !previous.updatedAt || !item.updatedAt || item.updatedAt >= previous.updatedAt) merged.set(item.id, item);
  }
  return [...merged.values()].sort((a, b) => (a.id ?? 0) - (b.id ?? 0));
}

function mergeDailyRecords<T extends { id?: number; dateKey: string }>(local: T[], remote: T[], tombstones: number[]): T[] {
  const removed = new Set(tombstones);
  const cutoff = addDays(getTodayKey(), -7);
  const merged = new Map<number, T>();
  for (const item of remote) if (typeof item.id === 'number' && !removed.has(item.id)) merged.set(item.id, item);
  for (const item of local) {
    if (typeof item.id !== 'number' || removed.has(item.id)) continue;
    const previous = merged.get(item.id);
    // Phone is authoritative for the latest 7 days; the sheet wins for older entries.
    if (!previous || item.dateKey >= cutoff) merged.set(item.id, item);
  }
  return [...merged.values()].sort((a, b) => (a.id ?? 0) - (b.id ?? 0));
}

function mergeDailyNotes(local: DailyNote[], remote: DailyNote[]): DailyNote[] {
  const cutoff = addDays(getTodayKey(), -6);
  const merged = new Map<string, DailyNote>();
  for (const note of [...remote, ...local]) {
    if (note.dateKey < cutoff && !note.perfect) continue;
    const previous = merged.get(note.dateKey);
    if (!previous || note.updatedAt >= previous.updatedAt) merged.set(note.dateKey, note);
  }
  return [...merged.values()].sort((a, b) => a.dateKey.localeCompare(b.dateKey));
}

function mergeFoodItems(local: FoodItem[], remote: FoodItem[]): FoodItem[] {
  const merged = new Map<number, FoodItem>();
  for (const item of remote) if (typeof item.id === 'number') merged.set(item.id, item);
  for (const item of local) {
    if (typeof item.id !== 'number') continue;
    const previous = merged.get(item.id);
    if (!previous) {
      merged.set(item.id, item);
      continue;
    }
    const localIsNewer = !previous.updatedAt || item.updatedAt >= previous.updatedAt;
    merged.set(item.id, localIsNewer ? item : previous);
  }
  const localIds = new Set(local.flatMap(item => typeof item.id === 'number' ? [item.id] : []));
  const today = getTodayKey();
  for (const item of merged.values()) {
    if (!localIds.has(item.id!) && item.isDeleted !== true && item.isTemp !== true) {
      item.isActive = false;
      item.isDeleted = true;
      item.deletedOn = today;
      item.updatedAt = new Date().toISOString();
    }
  }
  for (const child of merged.values()) {
    if (child.parentFoodId == null) continue;
    const parent = merged.get(child.parentFoodId);
    if (parent?.isDeleted === true) {
      child.isActive = false;
      child.isDeleted = true;
      child.deletedOn = parent.deletedOn ?? today;
    }
  }
  return [...merged.values()].sort((a, b) => (a.id ?? 0) - (b.id ?? 0));
}

function recordsForWrite(snapshot: SheetsSnapshot) {
  return [
    { title: TAB_NAMES.foodItems, columns: TABLE_COLUMNS.foodItems, rows: snapshot.foodItems },
    { title: TAB_NAMES.foodLogs, columns: TABLE_COLUMNS.foodLogs, rows: snapshot.foodLogs },
    { title: TAB_NAMES.waterLogs, columns: TABLE_COLUMNS.waterLogs, rows: snapshot.waterLogs },
    { title: TAB_NAMES.weightEntries, columns: TABLE_COLUMNS.weightEntries, rows: snapshot.weightEntries },
    { title: TAB_NAMES.profile, columns: TABLE_COLUMNS.profile, rows: snapshot.profile ? [snapshot.profile] : [] },
    { title: TAB_NAMES.reminderSettings, columns: TABLE_COLUMNS.reminderSettings, rows: snapshot.reminderSettings ? [snapshot.reminderSettings] : [] },
    { title: TAB_NAMES.exerciseLogs, columns: TABLE_COLUMNS.exerciseLogs, rows: snapshot.exerciseLogs },
    { title: TAB_NAMES.dailyNotes, columns: TABLE_COLUMNS.dailyNotes, rows: snapshot.dailyNotes },
    { title: TAB_NAMES.metadata, columns: ['key', 'value'], rows: [{ key: 'tombstones', value: JSON.stringify(snapshot.tombstones) }, { key: 'lastSyncedAt', value: new Date().toISOString() }, { key: 'last_sync_date', value: getTodayKey() }] },
  ];
}

async function readSpreadsheet(token: string, spreadsheetId: string): Promise<SheetsSnapshot> {
  const readTitles = Object.values(TAB_NAMES).map(titleRange);
  const query = new URLSearchParams(readTitles.map(range => ['ranges', range]));
  const result = await googleRequest<{ valueRanges?: { values?: unknown[][] }[] }>(`${SPREADSHEETS_API}/${spreadsheetId}/values:batchGet?${query.toString()}`, token);
  const ranges = result.valueRanges ?? [];
  const byTitle = new Map(Object.values(TAB_NAMES).map((title, index) => [title, ranges[index]?.values]));
  const metadataRows = byTitle.get(TAB_NAMES.metadata) ?? [];
  const metadata = new Map(metadataRows.slice(1).map(row => [String(row[0]), row[1]]));
  let remoteTombstones: SyncTombstones = {};
  try { remoteTombstones = JSON.parse(String(metadata.get('tombstones') ?? '{}')) as SyncTombstones; } catch { /* old or empty sheet */ }
  return {
    foodItems: parseRows<FoodItem>(byTitle.get(TAB_NAMES.foodItems), TABLE_COLUMNS.foodItems, ['recipeIngredients']),
    foodLogs: parseRows<FoodLogEntry>(byTitle.get(TAB_NAMES.foodLogs), TABLE_COLUMNS.foodLogs),
    waterLogs: parseRows<WaterLogEntry>(byTitle.get(TAB_NAMES.waterLogs), TABLE_COLUMNS.waterLogs),
    weightEntries: parseRows<WeightEntry>(byTitle.get(TAB_NAMES.weightEntries), TABLE_COLUMNS.weightEntries),
    profile: parseRows<UserProfile>(byTitle.get(TAB_NAMES.profile), TABLE_COLUMNS.profile, ['importantDates'])[0] ?? null,
    reminderSettings: parseRows<ReminderSettings>(byTitle.get(TAB_NAMES.reminderSettings), TABLE_COLUMNS.reminderSettings, ['reminders'])[0] ?? null,
    exerciseLogs: parseRows<ExerciseLogEntry>(byTitle.get(TAB_NAMES.exerciseLogs), TABLE_COLUMNS.exerciseLogs),
    dailyNotes: mergeDailyNotes(parseRows<DailyNote>(byTitle.get(TAB_NAMES.dailyNotes), TABLE_COLUMNS.dailyNotes), []),
    tombstones: remoteTombstones,
  };
}

async function writeDailyRows<T extends { id?: number }>(token: string, spreadsheetId: string, title: string, columns: readonly string[], next: T[], previous: T[]): Promise<void> {
  const previousById = new Map(previous.flatMap(row => typeof row.id === 'number' ? [[row.id, row] as const] : []));
  const updates: { range: string; majorDimension: string; values: (string | number | boolean)[][] }[] = [];
  const inserts: T[] = [];
  for (const row of next) {
    if (typeof row.id !== 'number') continue;
    const old = previousById.get(row.id);
    if (!old) { inserts.push(row); continue; }
    const currentCells = rowsFor(columns, [row as Record<string, unknown>]).slice(1)[0];
    const previousCells = rowsFor(columns, [old as Record<string, unknown>]).slice(1)[0];
    if (JSON.stringify(currentCells) === JSON.stringify(previousCells)) continue;
    const rowNumber = previous.findIndex(candidate => candidate.id === row.id) + 2;
    updates.push({ range: `'${title}'!A${rowNumber}`, majorDimension: 'ROWS', values: rowsFor(columns, [row as Record<string, unknown>]).slice(1) });
  }
  if (updates.length) await googleRequest(`${SPREADSHEETS_API}/${spreadsheetId}/values:batchUpdate`, token, {
    method: 'POST', body: JSON.stringify({ valueInputOption: 'RAW', data: updates }),
  });
  if (inserts.length) await googleRequest(`${SPREADSHEETS_API}/${spreadsheetId}/values/${encodeURIComponent(`'${title}'!A:Z`)}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`, token, {
    method: 'POST', body: JSON.stringify({ majorDimension: 'ROWS', values: rowsFor(columns, inserts as Record<string, unknown>[]).slice(1) }),
  });
}

async function writeDailyNotes(token: string, spreadsheetId: string, notes: DailyNote[]): Promise<void> {
  const title = TAB_NAMES.dailyNotes;
  const range = titleRange(title);
  await googleRequest(`${SPREADSHEETS_API}/${spreadsheetId}/values/${encodeURIComponent(range)}:clear`, token, {
    method: 'POST', body: JSON.stringify({}),
  });
  const writeRange = titleCellRange(title);
  const rows = rowsFor(TABLE_COLUMNS.dailyNotes, notes as unknown as Record<string, unknown>[]);
  await googleRequest(`${SPREADSHEETS_API}/${spreadsheetId}/values/${encodeURIComponent(writeRange)}?valueInputOption=RAW`, token, {
    method: 'PUT', body: JSON.stringify({ range: writeRange, majorDimension: 'ROWS', values: rows }),
  });
}

async function writeSpreadsheet(token: string, spreadsheetId: string, snapshot: SheetsSnapshot, previous: SheetsSnapshot): Promise<void> {
  const tables = recordsForWrite(snapshot);
  const dailyTitles = new Set<string>([TAB_NAMES.foodLogs, TAB_NAMES.waterLogs, TAB_NAMES.weightEntries, TAB_NAMES.exerciseLogs, TAB_NAMES.dailyNotes]);
  const data = tables.filter(table => table.title !== TAB_NAMES.dailyNotes).map(table => ({
    range: titleCellRange(table.title),
    majorDimension: 'ROWS',
    values: rowsFor(table.columns, dailyTitles.has(table.title) ? [] : table.rows as Record<string, unknown>[]),
  }));
  await googleRequest(`${SPREADSHEETS_API}/${spreadsheetId}/values:batchUpdate`, token, {
    method: 'POST',
    body: JSON.stringify({ valueInputOption: 'RAW', data }),
  });

  await Promise.all([
    writeDailyRows(token, spreadsheetId, TAB_NAMES.foodLogs, TABLE_COLUMNS.foodLogs, snapshot.foodLogs, previous.foodLogs),
    writeDailyRows(token, spreadsheetId, TAB_NAMES.waterLogs, TABLE_COLUMNS.waterLogs, snapshot.waterLogs, previous.waterLogs),
    writeDailyRows(token, spreadsheetId, TAB_NAMES.weightEntries, TABLE_COLUMNS.weightEntries, snapshot.weightEntries, previous.weightEntries),
    writeDailyRows(token, spreadsheetId, TAB_NAMES.exerciseLogs, TABLE_COLUMNS.exerciseLogs, snapshot.exerciseLogs, previous.exerciseLogs),
    writeDailyNotes(token, spreadsheetId, snapshot.dailyNotes),
  ]);
}

async function replaceLocalDatabase(snapshot: SheetsSnapshot): Promise<void> {
  await db.transaction('rw', [db.foodItems, db.foodLogs, db.waterLogs, db.userProfile, db.weightEntries, db.reminderSettings, db.exerciseLogs, db.dailyNotes], async () => {
    await Promise.all([db.foodItems.clear(), db.foodLogs.clear(), db.waterLogs.clear(), db.userProfile.clear(), db.weightEntries.clear(), db.reminderSettings.clear(), db.exerciseLogs.clear(), db.dailyNotes.clear()]);
    if (snapshot.foodItems.length) await db.foodItems.bulkPut(snapshot.foodItems);
    if (snapshot.foodLogs.length) await db.foodLogs.bulkPut(snapshot.foodLogs);
    if (snapshot.waterLogs.length) await db.waterLogs.bulkPut(snapshot.waterLogs);
    if (snapshot.weightEntries.length) await db.weightEntries.bulkPut(snapshot.weightEntries);
    if (snapshot.profile) await db.userProfile.put(snapshot.profile);
    if (snapshot.reminderSettings) await db.reminderSettings.put(snapshot.reminderSettings);
    if (snapshot.exerciseLogs.length) await db.exerciseLogs.bulkPut(snapshot.exerciseLogs);
    if (snapshot.dailyNotes.length) await db.dailyNotes.bulkPut(snapshot.dailyNotes);
  });
}

async function mergeIntoLocal(snapshot: SheetsSnapshot): Promise<void> {
  await db.transaction('rw', [db.foodItems, db.foodLogs, db.waterLogs, db.userProfile, db.weightEntries, db.reminderSettings, db.exerciseLogs, db.dailyNotes], async () => {
    await db.foodItems.bulkPut(snapshot.foodItems);
    await db.foodLogs.bulkPut(snapshot.foodLogs);
    await db.waterLogs.bulkPut(snapshot.waterLogs);
    await db.weightEntries.bulkPut(snapshot.weightEntries);
    if (snapshot.profile) await db.userProfile.put(snapshot.profile);
    if (snapshot.reminderSettings) await db.reminderSettings.put(snapshot.reminderSettings);
    if (snapshot.exerciseLogs.length) await db.exerciseLogs.bulkPut(snapshot.exerciseLogs);
    if (snapshot.dailyNotes.length) await db.dailyNotes.bulkPut(snapshot.dailyNotes);
  });
}

function mergeSnapshots(local: SheetsSnapshot, remote: SheetsSnapshot): SheetsSnapshot {
  const tombstones = mergeSyncTombstones(local.tombstones, remote.tombstones);
  return {
    foodItems: mergeFoodItems(local.foodItems, remote.foodItems),
    foodLogs: mergeDailyRecords(local.foodLogs, remote.foodLogs, tombstones.foodLogs ?? []),
    waterLogs: mergeDailyRecords(local.waterLogs, remote.waterLogs, tombstones.waterLogs ?? []),
    weightEntries: mergeRecords(local.weightEntries, remote.weightEntries, tombstones.weightEntries ?? []),
    profile: mergeSyncedProfile(local.profile, remote.profile),
    reminderSettings: local.reminderSettings ?? remote.reminderSettings,
    exerciseLogs: mergeDailyRecords(local.exerciseLogs, remote.exerciseLogs, tombstones.exerciseLogs ?? []),
    dailyNotes: mergeDailyNotes(local.dailyNotes, remote.dailyNotes),
    tombstones,
  };
}

export async function syncWithGoogleSheets(): Promise<{ restored: boolean; recordCount: number }> {
  const token = await getAccessToken();
  const spreadsheetId = await findOrCreateSpreadsheet(token);
  await ensureRequiredTabs(token, spreadsheetId);
  const [local, remote] = await Promise.all([readLocalSnapshot(), readSpreadsheet(token, spreadsheetId)]);
  const remoteHasData = hasUserData(remote);
  const localIsFresh = isFreshInstall(local);

  let merged: SheetsSnapshot;
  let restored = false;
  if (localIsFresh && remoteHasData) {
    const tombstones = mergeSyncTombstones(local.tombstones, remote.tombstones);
    merged = {
      ...remote,
      foodLogs: remote.foodLogs.filter(row => !tombstones.foodLogs?.includes(row.id!)),
      waterLogs: remote.waterLogs.filter(row => !tombstones.waterLogs?.includes(row.id!)),
      weightEntries: remote.weightEntries.filter(row => !tombstones.weightEntries?.includes(row.id!)),
      exerciseLogs: remote.exerciseLogs.filter(row => !tombstones.exerciseLogs?.includes(row.id!)),
      tombstones,
    };
    await replaceLocalDatabase(merged);
    restored = true;
  } else {
    merged = mergeSnapshots(local, remote);
    await mergeIntoLocal(merged);
  }

  saveSyncTombstones(merged.tombstones);
  await writeSpreadsheet(token, spreadsheetId, merged, remote);
  scheduleCloudSync();
  const recordCount = merged.foodItems.length + merged.foodLogs.length + merged.waterLogs.length + merged.weightEntries.length + merged.exerciseLogs.length + merged.dailyNotes.filter(note => note.note || note.perfect).length;
  return { restored, recordCount };
}

/** Attempt the weekly sync while the app is open; iOS suspends ordinary app timers in the background. */
export function startGoogleSheetsAutoSync(): () => void {
  let busy = false;
  const check = async () => {
    if (Capacitor.getPlatform() !== 'ios') return;
    if (document.visibilityState !== 'visible') return;
    const now = new Date();
    if (now.getDay() !== 0 || now.getHours() < 23 || (now.getHours() === 23 && now.getMinutes() < 28)) return;
    const sundayKey = getTodayKey();
    if (localStorage.getItem('nutritrack_google_auto_sync_date') === sundayKey || localStorage.getItem('nutritrack_google_auto_sync_attempt') === sundayKey || busy) return;
    busy = true;
    localStorage.setItem('nutritrack_google_auto_sync_attempt', sundayKey);
    try {
      await syncWithGoogleSheets();
      localStorage.setItem('nutritrack_google_auto_sync_date', sundayKey);
    } catch (error) {
      console.warn('Automatic Google Sheets sync could not finish.', error);
    } finally { busy = false; }
  };
  void check();
  const timer = window.setInterval(check, 60_000);
  const handleFocus = () => { void check(); };
  document.addEventListener('visibilitychange', handleFocus);
  window.addEventListener('focus', handleFocus);
  return () => {
    window.clearInterval(timer);
    document.removeEventListener('visibilitychange', handleFocus);
    window.removeEventListener('focus', handleFocus);
  };
}
