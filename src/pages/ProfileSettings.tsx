import { useState, useEffect } from 'react';
import { Save, Plus, Pencil, Trash2, Bell, Scale, RefreshCw, AlertTriangle, CalendarPlus, CalendarDays, ChevronDown } from 'lucide-react';
import { useProfile } from '../hooks/useProfile';
import { validateAge, validateHeight, validateWeight, parseOptionalNumber } from '../utils/validation';
import { addWeightEntry, getAllWeightEntries, deleteWeightEntry } from '../repositories/weightEntries';
import { getAllFoodItems, reactivateFoodItem } from '../repositories/foodItems';
import { getTodayKey, calculateBMI, getBMICategory, calculateMaintenanceCalories, calculateDailyCalorieTarget, isDateEditable } from '../utils/calculations';
import { getReminderSettings, updateReminderSettings } from '../repositories/reminders';
import { requestNotificationPermission, hasNotificationSupport, startReminderService, stopReminderService, rescheduleReminders } from '../services/notifications';
import { syncWithGoogleSheets } from '../services/googleSheetsSync';
import Toast from '../components/Toast';
import type { FoodItem, WeightEntry, ReminderSettings, Reminder, ImportantDateEntry } from '../types';
import { useCloudAuth } from '../components/CloudAuthGate';

const IMPORTANT_DATE_ITEMS = [
  'Hair cut', 'Beard', 'Bike service', 'Car service', 'Bike insurance', 'Car insurance',
  'ITR file', 'LIC date', 'Term insurance', 'Health insurance', 'PPF date', 'NPS date',
];
const LEGACY_IMPORTANT_DATE_NAMES: Record<string, string> = { 'Hair cut': 'Next hair cut', Beard: 'Next beard' };

export default function ProfileSettings() {
  const { profile, loading, updateProfile } = useProfile();
  const { session, signOut } = useCloudAuth();
  const [toast, setToast] = useState<string | null>(null);
  const [password, setPassword] = useState('');
  const [unlocked, setUnlocked] = useState(false);
  const [passwordError, setPasswordError] = useState('');

  // Personal info
  const [age, setAge] = useState('');
  const [sex, setSex] = useState<string>('');
  const [heightCm, setHeightCm] = useState('');
  const [currentWeight, setCurrentWeight] = useState('');
  const [targetWeight, setTargetWeight] = useState('');
  const [errors, setErrors] = useState<Record<string, string | null>>({});
  const [showPersonalForm, setShowPersonalForm] = useState(false);

  // Targets
  const [weightLossGoalInput, setWeightLossGoal] = useState('0.5');
  const [waterTarget, setWaterTarget] = useState('');
  const [calorieTolerance, setCalorieTolerance] = useState('');
  const [orangeThreshold, setOrangeThreshold] = useState('');
  const [showTargetsForm, setShowTargetsForm] = useState(false);
  const [personalNotes, setPersonalNotes] = useState('');
  const [importantDates, setImportantDates] = useState<ImportantDateEntry[]>(IMPORTANT_DATE_ITEMS.map(item => ({ item, lastDone: '', nextOn: '' })));
  const [showImportantDates, setShowImportantDates] = useState(false);

  // Weight history
  const [weightEntries, setWeightEntries] = useState<WeightEntry[]>([]);
  const [newWeight, setNewWeight] = useState('');
  const [newWeightDate, setNewWeightDate] = useState(getTodayKey());
  const [showWeightForm, setShowWeightForm] = useState(true);
  const [showCalorieWarning, setShowCalorieWarning] = useState(false);

  // Reminders
  const [reminderSettings, setReminderSettings] = useState<ReminderSettings | null>(null);
  const [remindersBusy, setRemindersBusy] = useState(false);
  const [notificationHelp, setNotificationHelp] = useState<string | null>(null);
  const [googleSyncBusy, setGoogleSyncBusy] = useState(false);
  const [googleSyncStatus, setGoogleSyncStatus] = useState('Sync your food, meal, water, weight, and profile data to Google Sheets for recovery.');
  const [recoverableFoods, setRecoverableFoods] = useState<FoodItem[]>([]);
  const [selectedRecoveryIds, setSelectedRecoveryIds] = useState<number[]>([]);

  useEffect(() => {
    if (profile) {
      setAge(profile.age !== null ? String(profile.age) : '');
      setSex(profile.sex ?? '');
      setHeightCm(profile.heightCm !== null ? String(profile.heightCm) : '');
      setCurrentWeight(profile.currentWeightKg !== null ? String(profile.currentWeightKg) : '');
      setTargetWeight(profile.targetWeightKg !== null ? String(profile.targetWeightKg) : '');
      setWeightLossGoal(String(profile.weightLossGoalKgPerWeek ?? 0.5));
      setWaterTarget(String(profile.dailyWaterTargetMl));
      setCalorieTolerance(String(profile.calorieTolerance));
      setOrangeThreshold(String(profile.orangeThresholdPercentage));
      setPersonalNotes(profile.personalNotes ?? '');
      const savedDates = profile.importantDates ?? [];
      setImportantDates(IMPORTANT_DATE_ITEMS.map(item => ({
        item,
        lastDone: (savedDates.find(entry => entry.item === item) ?? savedDates.find(entry => entry.item === LEGACY_IMPORTANT_DATE_NAMES[item]))?.lastDone ?? '',
        nextOn: (savedDates.find(entry => entry.item === item) ?? savedDates.find(entry => entry.item === LEGACY_IMPORTANT_DATE_NAMES[item]))?.nextOn ?? '',
      })));
    }
  }, [profile]);

  useEffect(() => {
    getAllWeightEntries().then(entries => { setWeightEntries(entries.reverse()); setShowWeightForm(entries.length === 0); });
    getReminderSettings().then(s => setReminderSettings(s ?? null));
  }, []);

  const savePersonalInfo = async () => {
    const errs: Record<string, string | null> = {};
    errs.age = validateAge(age);
    errs.height = validateHeight(heightCm);
    errs.weight = validateWeight(currentWeight);
    if (targetWeight) errs.targetWeight = validateWeight(targetWeight);
    setErrors(errs);
    if (Object.values(errs).some(v => v !== null)) return;

    await updateProfile({
      age: parseOptionalNumber(age) as number | null,
      sex: (sex || null) as 'male' | 'female' | 'prefer-not-to-say' | null,
      heightCm: parseOptionalNumber(heightCm) as number | null,
      currentWeightKg: parseOptionalNumber(currentWeight) as number | null,
      targetWeightKg: parseOptionalNumber(targetWeight) as number | null,
      personalInfoUpdatedAt: new Date().toISOString(),
    });

    // Also create a weight entry if weight was provided
    const weightVal = parseOptionalNumber(currentWeight);
    if (weightVal !== null) {
      await addWeightEntry({
        weightKg: weightVal,
        dateKey: getTodayKey(),
        loggedAt: new Date().toISOString(),
      });
      const entries = await getAllWeightEntries();
      setWeightEntries(entries.reverse());
    }

    setShowPersonalForm(false);
    setToast('Personal info saved');
  };

  const saveTargets = async () => {
    const water = Number(waterTarget);
    const tol = Number(calorieTolerance);
    const orange = Number(orangeThreshold);
    const goal = Number(weightLossGoalInput);
    if (![0.5, 0.6, 0.7, 0.8, 0.9, 1].includes(goal) || isNaN(water) || water < 0 || isNaN(tol) || tol < 0 || isNaN(orange) || orange < 100) {
      setToast('Please enter valid target values');
      return;
    }
    await updateProfile({
      dailyWaterTargetMl: water,
      weightLossGoalKgPerWeek: goal,
      calorieTolerance: tol,
      orangeThresholdPercentage: orange,
      targetsUpdatedAt: new Date().toISOString(),
    });
    setShowTargetsForm(false);
    setToast('Targets saved');
  };

  const handleAddWeight = async () => {
    const err = validateWeight(newWeight);
    if (err) { setErrors({ ...errors, newWeight: err }); return; }
    await addWeightEntry({
      weightKg: Number(newWeight),
      dateKey: newWeightDate,
      loggedAt: new Date().toISOString(),
    });
    if (newWeightDate === getTodayKey()) {
      await updateProfile({ currentWeightKg: Number(newWeight) });
      setCurrentWeight(newWeight);
    }
    setNewWeight('');
    const entries = await getAllWeightEntries();
    setWeightEntries(entries.reverse());
    setShowWeightForm(false);
    setToast('Weight recorded');
  };

  const handleDeleteWeight = async (id: number) => {
    await deleteWeightEntry(id);
    const entries = await getAllWeightEntries();
    setWeightEntries(entries.reverse());
    setToast('Weight entry deleted');
  };

  const updateImportantDate = async (item: string, field: 'lastDone' | 'nextOn', value: string) => {
    const updated = importantDates.map(entry => entry.item === item ? { ...entry, [field]: value } : entry);
    setImportantDates(updated);
    await updateProfile({ importantDates: updated });
    await rescheduleReminders();
  };

  // Reminders
  const toggleReminders = async (enabled: boolean) => {
    if (remindersBusy) return;
    setRemindersBusy(true);
    setNotificationHelp(null);
    try {
      // Persist and reflect the requested state first so the switch responds
      // even when iOS requires the user to enable notification permission in Settings.
      await updateReminderSettings({ enabled });
      const saved = await getReminderSettings();
      setReminderSettings(saved ?? null);

      if (!enabled) {
        await stopReminderService();
        setToast('Reminders turned off');
        return;
      }
      if (!hasNotificationSupport()) {
        setNotificationHelp('Notifications are not available on this device.');
        return;
      }

      const granted = await requestNotificationPermission();
      if (!granted) {
        setNotificationHelp('Allow notifications in iPhone Settings → Notifications → NutriTrack, then try again.');
        return;
      }
      await startReminderService();
      setToast('Reminders enabled');
    } catch (error) {
      console.error('Unable to update reminders:', error);
      setNotificationHelp(error instanceof Error ? error.message : 'Could not update reminders. Please try again.');
    } finally {
      setRemindersBusy(false);
    }
  };

  const updateReminder = async (index: number, updates: Partial<Reminder>) => {
    if (!reminderSettings) return;
    const reminders = [...reminderSettings.reminders];
    reminders[index] = { ...reminders[index], ...updates };
    await updateReminderSettings({ reminders });
    const s = await getReminderSettings();
    setReminderSettings(s ?? null);
    await rescheduleReminders();
  };

  const addReminder = async () => {
    const reminders = [...(reminderSettings?.reminders ?? []), { id: `reminder-${Date.now()}`, label: 'New reminder', time: '09:00', enabled: true, frequency: 'daily' as const, dayOfWeek: 1, dayOfMonth: 1, month: 1 }];
    await updateReminderSettings({ enabled: reminderSettings?.enabled ?? false, reminders });
    const saved = await getReminderSettings(); setReminderSettings(saved ?? null);
    if (saved?.enabled) await rescheduleReminders();
  };

  const deleteReminder = async (index: number) => {
    if (!reminderSettings) return;
    const reminders = reminderSettings.reminders.filter((_, current) => current !== index);
    await updateReminderSettings({ reminders });
    const saved = await getReminderSettings(); setReminderSettings(saved ?? null);
    await rescheduleReminders();
  };

  const handleGoogleSync = async () => {
    setGoogleSyncBusy(true);
    setGoogleSyncStatus('Connecting to Google and syncing your data…');
    try {
      const result = await syncWithGoogleSheets();
      const time = new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
      setGoogleSyncStatus(`${result.restored ? 'Restored from Google Sheets' : 'Synced with Google Sheets'} at ${time}. ${result.recordCount} records available.`);
      setToast(result.restored ? 'Data restored from Google Sheets' : 'Data synced with Google Sheets');
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Google Sheets sync failed.';
      setGoogleSyncStatus(message);
      setToast(message);
    } finally {
      setGoogleSyncBusy(false);
    }
  };

  const handleLoadRecoverableFoods = async () => {
    setGoogleSyncBusy(true);
    try {
      await syncWithGoogleSheets();
      const deleted = (await getAllFoodItems()).filter(item => item.isDeleted === true);
      setRecoverableFoods(deleted);
      setSelectedRecoveryIds([]);
      setToast(deleted.length ? 'Choose foods to restore' : 'No deleted foods found in Google Sheets');
    } catch (error) {
      setToast(error instanceof Error ? error.message : 'Could not load deleted foods');
    } finally { setGoogleSyncBusy(false); }
  };

  const restoreSelectedFoods = async () => {
    await Promise.all(selectedRecoveryIds.map(id => reactivateFoodItem(id)));
    setRecoverableFoods(prev => prev.filter(item => !selectedRecoveryIds.includes(item.id!)));
    setSelectedRecoveryIds([]);
    setToast('Selected foods restored');
  };

  const bmi = profile?.heightCm && profile?.currentWeightKg
    ? calculateBMI(profile.currentWeightKg, profile.heightCm) : null;
  const currentMaintenance = profile?.currentWeightKg && profile ? calculateMaintenanceCalories(profile, profile.currentWeightKg) : null;
  const savedWeightLossGoal = profile?.weightLossGoalKgPerWeek ?? 0.5;
  const calculatedTarget = currentMaintenance === null ? null : calculateDailyCalorieTarget(currentMaintenance, savedWeightLossGoal);
  const hasPersonalInfo = Boolean(profile && (profile.personalInfoUpdatedAt || profile.age !== null || profile.sex !== null || profile.heightCm !== null || profile.currentWeightKg !== null || profile.targetWeightKg !== null));
  const hasSavedTargets = Boolean(profile && (profile.targetsUpdatedAt || profile.dailyWaterTargetMl !== 2500 || profile.calorieTolerance !== 100 || profile.orangeThresholdPercentage !== 110 || (profile.weightLossGoalKgPerWeek ?? 0.5) !== 0.5));
  const personalSavedAt = profile?.personalInfoUpdatedAt ?? profile?.updatedAt;
  const targetsSavedAt = profile?.targetsUpdatedAt ?? profile?.updatedAt;
  const formatSavedDate = (date?: string) => date ? new Date(date).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : 'Date unavailable';

  if (loading) return <div className="text-center text-text-secondary py-20">Loading...</div>;

  if (!unlocked) return <div className="mx-auto max-w-sm pt-12">
    <section className="card card-violet space-y-4">
      <h1 className="text-xl font-bold text-text-primary">Profile & Settings</h1>
      {session && <section className="card card-elevated flex flex-wrap items-center justify-between gap-3">
        <div><p className="text-xs text-text-secondary">Signed in</p><p className="text-sm text-text-primary">{session?.user.email}</p></div>
        <button className="btn btn-secondary" onClick={() => { void signOut(); }}>Sign out</button>
      </section>}
      <p className="text-sm text-text-secondary">Enter the password to open Profile & Settings.</p>
      <form onSubmit={event => { event.preventDefault(); if (password === '10451') { setUnlocked(true); setPasswordError(''); } else setPasswordError('Incorrect password.'); }} className="space-y-3">
        <input className="input w-full" type="password" inputMode="numeric" autoComplete="current-password" value={password} onChange={event => setPassword(event.target.value)} aria-label="Profile password" />
        {passwordError && <p className="text-sm text-danger">{passwordError}</p>}
        <button className="btn btn-primary w-full" type="submit">Unlock</button>
      </form>
    </section>
  </div>;

  return (
    <div className="space-y-6">
      <h1 className="text-xl font-bold text-text-primary">Profile & Settings</h1>

      {/* Personal Info */}
      <section className="card card-violet space-y-4">
        <h2 className="text-base font-semibold text-text-primary">Personal Information</h2>
        {!showPersonalForm ? (hasPersonalInfo ? <>
          <p className="text-xs text-text-secondary">Saved on {formatSavedDate(personalSavedAt)}</p>
          <div className="grid grid-cols-2 gap-3">
            {[['Age', profile?.age ? `${profile.age} years` : 'Not set'], ['Sex', profile?.sex?.replaceAll('-', ' ') || 'Not set'], ['Height', profile?.heightCm ? `${profile.heightCm} cm` : 'Not set'], ['Current weight', profile?.currentWeightKg ? `${profile.currentWeightKg} kg` : 'Not set'], ['Target weight', profile?.targetWeightKg ? `${profile.targetWeightKg} kg` : 'Not set']].map(([label, value]) => <div key={label} className="rounded-xl bg-bg-elevated p-3"><p className="text-xs text-text-secondary">{label}</p><p className="mt-1 text-sm font-medium capitalize text-text-primary">{value}</p></div>)}
          </div>
          {bmi !== null && <p className="text-sm text-text-secondary">BMI: <span className="font-medium text-text-primary">{bmi}</span> ({getBMICategory(bmi)}) <span className="text-xs">(estimate, not a diagnosis)</span></p>}
          <button className="btn btn-secondary" onClick={() => setShowPersonalForm(true)}><Pencil size={14} /> Update personal details</button>
        </> : <button className="btn btn-primary" onClick={() => setShowPersonalForm(true)}><Plus size={14} /> Add personal information</button>) : <>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-sm text-text-secondary mb-1">Age</label>
            <input className="input" type="number" value={age} onChange={e => setAge(e.target.value)} placeholder="e.g. 25" />
            {errors.age && <p className="text-danger text-xs mt-1">{errors.age}</p>}
          </div>
          <div>
            <label className="block text-sm text-text-secondary mb-1">Sex</label>
            <select className="select w-full" value={sex} onChange={e => setSex(e.target.value)}>
              <option value="">Not specified</option>
              <option value="male">Male</option>
              <option value="female">Female</option>
              <option value="prefer-not-to-say">Prefer not to say</option>
            </select>
          </div>
          <div>
            <label className="block text-sm text-text-secondary mb-1">Height (cm)</label>
            <input className="input" type="number" value={heightCm} onChange={e => setHeightCm(e.target.value)} placeholder="e.g. 170" />
            {errors.height && <p className="text-danger text-xs mt-1">{errors.height}</p>}
          </div>
          <div>
            <label className="block text-sm text-text-secondary mb-1">Current Weight (kg)</label>
            <input className="input" type="number" step="0.1" value={currentWeight} onChange={e => setCurrentWeight(e.target.value)} placeholder="e.g. 70" />
            {errors.weight && <p className="text-danger text-xs mt-1">{errors.weight}</p>}
          </div>
          <div>
            <label className="block text-sm text-text-secondary mb-1">Target Weight (kg) — optional</label>
            <input className="input" type="number" step="0.1" value={targetWeight} onChange={e => setTargetWeight(e.target.value)} placeholder="e.g. 65" />
            {errors.targetWeight && <p className="text-danger text-xs mt-1">{errors.targetWeight}</p>}
          </div>
        </div>
        {bmi !== null && (
          <p className="text-sm text-text-secondary">
            BMI: <span className="text-text-primary font-medium">{bmi}</span> ({getBMICategory(bmi)})
            <span className="text-xs ml-1">(estimate, not a diagnosis)</span>
          </p>
        )}
        <div className="flex gap-2"><button className="btn btn-primary" onClick={savePersonalInfo}><Save size={14} /> Save personal information</button><button className="btn btn-secondary" onClick={() => setShowPersonalForm(false)}>Cancel</button></div>
        </>}
      </section>

      {/* Targets */}
      <section className="card card-teal space-y-4">
        <h2 className="text-base font-semibold text-text-primary">Daily Targets & Thresholds</h2>
        {!showTargetsForm ? (hasSavedTargets ? <>
          <p className="text-xs text-text-secondary">Saved on {formatSavedDate(targetsSavedAt)}</p>
          <div className="grid grid-cols-2 gap-3">
            {[['Weight-loss goal', `${savedWeightLossGoal.toFixed(1)} kg per week`], ['Daily water target', `${profile?.dailyWaterTargetMl ?? 2500} ml`], ['Green zone tolerance', `±${profile?.calorieTolerance ?? 100} kcal`], ['Orange threshold', `${profile?.orangeThresholdPercentage ?? 110}% of target`], ['Daily calorie target', calculatedTarget === null ? 'Add personal details to estimate' : `${calculatedTarget} kcal`], ['Maintenance estimate', currentMaintenance === null ? 'Unavailable' : `${currentMaintenance} kcal`]].map(([label, value]) => <div key={label} className="rounded-xl bg-bg-elevated p-3"><p className="text-xs text-text-secondary">{label}</p><p className="mt-1 text-sm font-medium text-text-primary">{value}</p></div>)}
          </div>
          <button className="btn btn-secondary" onClick={() => setShowTargetsForm(true)}><Pencil size={14} /> Update targets</button>
        </> : <button className="btn btn-primary" onClick={() => setShowTargetsForm(true)}><Plus size={14} /> Add daily targets</button>) : <>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-sm text-text-secondary mb-1">Weight-loss goal</label>
            <select className="select w-full" value={weightLossGoalInput} onChange={e => setWeightLossGoal(e.target.value)}>
              {[0.5, 0.6, 0.7, 0.8, 0.9, 1].map(goal => <option key={goal} value={goal}>{goal.toFixed(1)} kg per week</option>)}
            </select>
          </div>
          <div>
            <label className="block text-sm text-text-secondary mb-1">Daily Water Target (ml)</label>
            <input className="input" type="number" value={waterTarget} onChange={e => setWaterTarget(e.target.value)} />
          </div>
          <div>
            <label className="block text-sm text-text-secondary mb-1">Green Zone Tolerance (±kcal)</label>
            <input className="input" type="number" value={calorieTolerance} onChange={e => setCalorieTolerance(e.target.value)} />
          </div>
          <div>
            <label className="block text-sm text-text-secondary mb-1">Orange Threshold (% of target)</label>
            <input className="input" type="number" value={orangeThreshold} onChange={e => setOrangeThreshold(e.target.value)} />
            <p className="text-xs text-text-secondary mt-1">Red zone begins above this percentage</p>
          </div>
        </div>
        <div className="rounded-xl bg-bg-elevated p-3 flex items-center justify-between gap-3">
          <div>
            <p className="text-xs text-text-secondary">Estimated daily calorie target</p>
            <p className="text-lg font-semibold text-text-primary">{calculatedTarget === null ? 'Add age, sex, height, and weight to your profile' : `${calculatedTarget} kcal`}</p>
            {currentMaintenance !== null && <p className="text-xs text-text-secondary">Maintenance estimate: {currentMaintenance} kcal · deficit: {Math.round(savedWeightLossGoal * 7700 / 7)} kcal/day</p>}
          </div>
          {calculatedTarget !== null && calculatedTarget < 1200 && <div className="relative">
            <button className="text-warning-yellow p-2" aria-label="Read low calorie target warning" onClick={() => setShowCalorieWarning(value => !value)}><AlertTriangle size={20} /></button>
            {showCalorieWarning && <div className="absolute right-0 top-full mt-1 z-20 w-64 rounded-xl border border-warning-yellow/40 bg-bg-secondary p-3 text-xs text-text-primary shadow-lg">This calorie target is low. Calorie needs vary from person to person. Consider checking with a health professional before following a low target.</div>}
          </div>}
        </div>
        <div className="flex gap-2"><button className="btn btn-primary" onClick={saveTargets}><Save size={14} /> Save targets</button><button className="btn btn-secondary" onClick={() => setShowTargetsForm(false)}>Cancel</button></div>
        </>}
      </section>

      <section className="card card-blue space-y-4">
        <button type="button" className="flex w-full items-center justify-between text-left" onClick={() => setShowImportantDates(open => !open)} aria-expanded={showImportantDates}>
          <span className="text-base font-semibold text-text-primary flex items-center gap-2"><CalendarDays size={18} /> Imp dates</span>
          <ChevronDown size={18} className={`transition-transform ${showImportantDates ? 'rotate-180' : ''}`} />
        </button>
        {showImportantDates && <>
        <p className="text-xs text-text-secondary">Set the last completed date and the next due date. With Reminders enabled, you’ll get a 10:50 AM reminder each day for the 7 days before the due date.</p>
        <div>
          <table className="hidden w-full table-fixed text-left text-sm sm:table">
            <colgroup><col className="w-[28%]" /><col className="w-[36%]" /><col className="w-[36%]" /></colgroup>
            <thead><tr className="border-b border-border text-xs text-text-secondary"><th className="px-2 py-2 font-medium">Item</th><th className="px-2 py-2 font-medium">Last done</th><th className="px-2 py-2 font-medium">Next on</th></tr></thead>
            <tbody>{importantDates.map(entry => <tr key={entry.item} className="border-b border-border/50">
              <td className="break-words px-2 py-2 text-text-primary">{entry.item}</td>
              <td className="min-w-0 px-2 py-2"><input className="input important-date-input px-2 text-xs" type="date" aria-label={`${entry.item} last done`} value={entry.lastDone} onChange={event => { void updateImportantDate(entry.item, 'lastDone', event.target.value); }} /></td>
              <td className="min-w-0 px-2 py-2"><input className="input important-date-input px-2 text-xs" type="date" aria-label={`${entry.item} next on`} value={entry.nextOn} onChange={event => { void updateImportantDate(entry.item, 'nextOn', event.target.value); }} /></td>
            </tr>)}</tbody>
          </table>
          <div className="space-y-3 sm:hidden">
            {importantDates.map(entry => <div key={entry.item} className="rounded-xl border border-border bg-bg-elevated p-3 space-y-2">
              <p className="text-sm font-medium text-text-primary">{entry.item}</p>
              <label className="block min-w-0 text-xs text-text-secondary">Last done<input className="input important-date-input mt-1" type="date" aria-label={`${entry.item} last done`} value={entry.lastDone} onChange={event => { void updateImportantDate(entry.item, 'lastDone', event.target.value); }} /></label>
              <label className="block min-w-0 text-xs text-text-secondary">Next on<input className="input important-date-input mt-1" type="date" aria-label={`${entry.item} next on`} value={entry.nextOn} onChange={event => { void updateImportantDate(entry.item, 'nextOn', event.target.value); }} /></label>
            </div>)}
          </div>
        </div>
        </>}
      </section>

      {/* Weight History */}
      <section className="card card-blue space-y-4">
        <div className="flex items-center justify-between gap-3">
          <h2 className="min-w-0 text-base font-semibold text-text-primary flex items-center gap-2"><Scale size={18} /> Weight History</h2>
          {!showWeightForm && <button className="btn btn-secondary shrink-0" onClick={() => { setNewWeight(''); setNewWeightDate(getTodayKey()); setErrors(prev => ({ ...prev, newWeight: null })); setShowWeightForm(true); }}><CalendarPlus size={14} /> Log new entry</button>}
        </div>
        {showWeightForm ? <div className="grid grid-cols-1 sm:grid-cols-[1fr_1fr_auto] gap-3 items-end">
          <div className="flex-1">
            <label className="block text-sm text-text-secondary mb-1">Weight (kg)</label>
            <input className="input" type="number" step="0.1" value={newWeight} onChange={e => { setNewWeight(e.target.value); setErrors(prev => ({ ...prev, newWeight: null })); }} />
            {errors.newWeight && <p className="text-danger text-xs mt-1">{errors.newWeight}</p>}
          </div>
          <div>
            <label className="block text-sm text-text-secondary mb-1">Date</label>
            <input className="input" type="date" max={getTodayKey()} value={newWeightDate} onChange={e => setNewWeightDate(e.target.value)} />
          </div>
          <button className="btn btn-primary w-full" onClick={handleAddWeight}><Plus size={14} /> Save entry</button>
        </div> : null}
        {weightEntries.length > 0 && (
          <div className="space-y-1 max-h-48 overflow-y-auto">
            {weightEntries.slice(0, 20).map(w => (
              <div key={w.id} className="grid grid-cols-[minmax(0,1fr)_9rem_2rem] items-center gap-2 py-1.5 px-2 rounded-lg hover:bg-bg-elevated text-sm">
                <span className="text-text-primary">{w.weightKg} kg</span>
                <span className="text-text-secondary text-xs text-center">{new Date(`${w.dateKey}T12:00:00`).toLocaleDateString('en-GB')}</span>
                <button className="btn-ghost p-1 rounded text-danger justify-self-end" onClick={() => handleDeleteWeight(w.id!)} aria-label="Delete" disabled={!isDateEditable(w.dateKey)}><Trash2 size={14} /></button>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="card card-lime space-y-3">
        <h2 className="text-base font-semibold text-text-primary">My Notes</h2>
        <p className="text-xs text-text-secondary">Private notes for yourself. These stay saved until you change or remove them.</p>
        <textarea className="input min-h-28 resize-y" value={personalNotes} onChange={event => setPersonalNotes(event.target.value)} placeholder="Add notes or bullet points…" />
        <button className="btn btn-secondary btn-sm self-start" onClick={async () => { await updateProfile({ personalNotes }); setToast('Notes saved'); }}><Save size={14} /> Save notes</button>
      </section>

      {/* Reminders */}
      <section className="card card-rose space-y-4">
        <h2 className="text-base font-semibold text-text-primary flex items-center gap-2"><Bell size={18} /> Reminders</h2>
        {!hasNotificationSupport() && (
          <p className="text-sm text-warning-yellow">Your browser does not support notifications.</p>
        )}
        <div className="flex items-center justify-between rounded-xl bg-bg-elevated px-4 py-3">
          <label className="text-sm font-medium text-text-primary">Enable reminders</label>
          <button
            type="button"
            className={`settings-switch ${reminderSettings?.enabled ? 'settings-switch-on' : ''}`}
            disabled={remindersBusy}
            onClick={() => toggleReminders(!reminderSettings?.enabled)}
            role="switch"
            aria-checked={reminderSettings?.enabled ?? false}
            aria-label="Enable reminders"
          >
            <span className="settings-switch-thumb" />
          </button>
        </div>
        <div className="space-y-2">
          {reminderSettings?.reminders.map((r, i) => (
            <div key={r.id ?? i} className="reminder-card rounded-xl bg-bg-elevated p-3 space-y-2">
              <div className="reminder-fields grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_minmax(0,0.8fr)_minmax(0,1fr)_auto] gap-2 items-center">
                <input className="input reminder-control" value={r.label} aria-label="Reminder name" onChange={e => updateReminder(i, { label: e.target.value })} />
                <input type="time" className="input reminder-control reminder-time" value={r.time} onChange={e => updateReminder(i, { time: e.target.value })} aria-label="Reminder time" />
                <select className="select reminder-control" value={r.frequency ?? 'daily'} onChange={e => updateReminder(i, { frequency: e.target.value as Reminder['frequency'] })} aria-label="Reminder frequency">
                  <option value="daily">Daily</option><option value="weekly">Weekly</option><option value="monthly">Monthly</option><option value="quarterly">Quarterly</option><option value="six-month">Every 6 months</option><option value="yearly">Yearly</option>
                </select>
                <div className="flex items-center justify-end gap-2">
                  <button type="button" className={`settings-switch settings-switch-small ${r.enabled ? 'settings-switch-on' : ''}`} onClick={() => updateReminder(i, { enabled: !r.enabled })} role="switch" aria-checked={r.enabled} aria-label={`Enable ${r.label}`}><span className="settings-switch-thumb" /></button>
                  <button type="button" className="btn-ghost p-1.5 rounded text-danger" onClick={() => deleteReminder(i)} aria-label={`Delete ${r.label}`}><Trash2 size={14} /></button>
                </div>
              </div>
              {r.frequency === 'weekly' && <select className="select w-full min-w-0" value={r.dayOfWeek ?? 1} onChange={e => updateReminder(i, { dayOfWeek: Number(e.target.value) })} aria-label="Day of week">{['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'].map((day, value) => <option key={day} value={value}>{day}</option>)}</select>}
              {['monthly', 'quarterly', 'six-month', 'yearly'].includes(r.frequency ?? 'daily') && <div className="flex flex-wrap items-center gap-2 text-sm text-text-secondary"><span>On day</span><input className="input w-20" type="number" min="1" max="31" value={r.dayOfMonth ?? 1} onChange={e => updateReminder(i, { dayOfMonth: Math.min(31, Math.max(1, Number(e.target.value))) })} />{r.frequency === 'yearly' && <><span>of month</span><select className="select" value={r.month ?? 1} onChange={e => updateReminder(i, { month: Number(e.target.value) })}>{'January February March April May June July August September October November December'.split(' ').map((month, index) => <option key={month} value={index + 1}>{month}</option>)}</select></>}</div>}
            </div>
          ))}
        </div>
        <button className="btn btn-secondary btn-sm" onClick={addReminder}><Plus size={14} /> Add reminder</button>
        <p className="text-xs text-text-secondary">Scheduled reminders arrive at the selected times; turning them on does not send one immediately.</p>
        {notificationHelp && <p className="text-sm text-warning-yellow">{notificationHelp}</p>}
      </section>

      {/* Data Management */}
      <section className="card card-amber space-y-4">
        <h2 className="text-base font-semibold text-text-primary">Data Management</h2>
        <div className="rounded-xl bg-bg-elevated p-3 space-y-3">
          <h3 className="text-sm font-medium text-text-primary">Google Sheets backup</h3>
          <p className="text-xs text-text-secondary" role="status">{googleSyncStatus}</p>
          <button type="button" className="btn btn-secondary" onClick={handleGoogleSync} disabled={googleSyncBusy}>
            <RefreshCw size={14} className={googleSyncBusy ? 'animate-spin' : ''} />
            {googleSyncBusy ? 'Syncing…' : 'Sync all data'}
          </button>
          <button type="button" className="btn btn-secondary" onClick={handleLoadRecoverableFoods} disabled={googleSyncBusy}>Recover deleted foods</button>
          {recoverableFoods.length > 0 && <div className="space-y-2 border-t border-border pt-3">
            <p className="text-xs text-text-secondary">Choose foods to restore. They will become active on the next sync.</p>
            {recoverableFoods.map(food => <label key={food.id} className="flex items-center gap-2 text-sm text-text-primary"><input type="checkbox" checked={selectedRecoveryIds.includes(food.id!)} onChange={e => setSelectedRecoveryIds(ids => e.target.checked ? [...ids, food.id!] : ids.filter(id => id !== food.id))} />{food.name}{food.deletedOn ? <span className="text-xs text-text-secondary">({food.deletedOn})</span> : null}</label>)}
            <button type="button" className="btn btn-primary btn-sm" onClick={restoreSelectedFoods} disabled={selectedRecoveryIds.length === 0}>Restore selected</button>
          </div>}
        </div>
      </section>

      {toast && <Toast message={toast} onClose={() => setToast(null)} />}
    </div>
  );
}
