import { nativeBridge } from './nativeBridge';
import { getReminderSettings, updateReminderSettings } from '../repositories/reminders';
import { getFoodLogsByDate } from '../repositories/foodLogs';
import { getAllWeightEntries } from '../repositories/weightEntries';
import { getTodayKey } from '../utils/calculations';
import { getProfile } from '../repositories/profile';
import type { Reminder } from '../types';
import { isWebPushConfigured } from './webPush';
import { getImportantDateNotifications, getImportantDatesDue, IMPORTANT_DATE_REMINDER_TIME } from '../utils/importantDates';

// ─── Platform detection ──────────────────────────────────────────────
function isCapacitorNative(): boolean {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const win = window as any;
  return typeof win.Capacitor !== 'undefined' && win.Capacitor.isNativePlatform();
}

function isCapacitorIos(): boolean {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const win = window as any;
  return typeof win.Capacitor !== 'undefined' && win.Capacitor.getPlatform?.() === 'ios';
}

// ─── Capacitor Local Notifications (iOS/Android) ────────────────────
async function getCapacitorNotifications() {
  const { LocalNotifications } = await import('@capacitor/local-notifications');
  return LocalNotifications;
}

function withTimeout<T>(promise: Promise<T>, operation: string): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${operation} timed out. Close and reopen NutriTrack, then try again.`)), 8000);
    promise.then(
      value => { clearTimeout(timer); resolve(value); },
      error => { clearTimeout(timer); reject(error); },
    );
  });
}

export async function requestNotificationPermission(): Promise<boolean> {
  if (isCapacitorIos()) {
    const result = await withTimeout(nativeBridge.requestAuthorization(), 'iOS notification permission request');
    return result.granted;
  }
  if (isCapacitorNative()) {
    const LocalNotifications = await getCapacitorNotifications();
    // Make the system authorization request directly from the user's tap.
    // Checking first can leave the UI waiting without ever presenting iOS's prompt.
    const result = await withTimeout(LocalNotifications.requestPermissions(), 'iOS notification permission request');
    return result.display === 'granted';
  }
  // Web fallback
  if (!('Notification' in window)) return false;
  if (Notification.permission === 'granted') return true;
  if (Notification.permission === 'denied') return false;
  const result = await Notification.requestPermission();
  return result === 'granted';
}

export function hasNotificationSupport(): boolean {
  if (isCapacitorNative()) return true;
  return 'Notification' in window;
}

export function getNotificationPermission(): string {
  if (isCapacitorNative()) return 'default'; // Will be checked async
  if (!('Notification' in window)) return 'unsupported';
  return Notification.permission;
}

/** Request access and schedule a near-immediate local notification for testing. */
export async function sendTestNotification(): Promise<void> {
  const granted = await requestNotificationPermission();
  if (!granted) {
    throw new Error('Notifications are blocked. Enable them in iPhone Settings, then try again.');
  }

  if (isCapacitorNative()) {
    if (isCapacitorIos()) {
      await withTimeout(nativeBridge.scheduleTest(), 'Test notification scheduling');
      return;
    }
    const LocalNotifications = await getCapacitorNotifications();
    await withTimeout(LocalNotifications.schedule({
      notifications: [{
        id: 999,
        title: 'NutriTrack test',
        body: 'Notifications are working on this iPhone.',
        schedule: { at: new Date(Date.now() + 4000) },
        sound: 'default',
        foreground: true,
      }],
    }), 'Test notification scheduling');
    return;
  }

  if ('Notification' in window) {
    new Notification('NutriTrack test', { body: 'Notifications are working.' });
  }
}

// ─── Schedule iOS local notifications ────────────────────────────────
async function scheduleNativeReminders(): Promise<void> {
  const settings = await getReminderSettings();
  if (!settings?.enabled) {
    await cancelNativeReminders();
    return;
  }

  try {
    const occurrenceDates = (reminder: Reminder, max: number): Date[] => {
      const [hour, minute] = reminder.time.split(':').map(Number);
      const frequency = reminder.frequency ?? 'daily';
      const now = new Date();
      const dates: Date[] = [];
      if (frequency === 'daily' || frequency === 'weekly') {
        const candidate = new Date(now); candidate.setHours(hour, minute, 0, 0);
        if (candidate <= now) candidate.setDate(candidate.getDate() + 1);
        for (let offset = 0; dates.length < max && offset < 370; offset++) {
          const d = new Date(candidate); d.setDate(candidate.getDate() + offset);
          if (frequency === 'daily' || d.getDay() === (reminder.dayOfWeek ?? 1)) dates.push(d);
        }
        return dates;
      }
      const step = frequency === 'quarterly' ? 3 : frequency === 'six-month' ? 6 : frequency === 'yearly' ? 12 : 1;
      const desiredDay = reminder.dayOfMonth ?? 1;
      const desiredMonth = (reminder.month ?? now.getMonth() + 1) - 1;
      for (let offset = 0; dates.length < max && offset <= 36; offset += step) {
        let year = now.getFullYear();
        let month = now.getMonth() + offset;
        if (frequency === 'yearly') month = desiredMonth;
        year += Math.floor(month / 12);
        month %= 12;
        if (frequency === 'yearly') year = now.getFullYear() + Math.floor((offset + (now.getMonth() > desiredMonth ? 12 : 0)) / 12);
        const day = Math.min(desiredDay, new Date(year, month + 1, 0).getDate());
        const d = new Date(year, month, day, hour, minute, 0, 0);
        if (d > now) dates.push(d);
      }
      return dates;
    };

    // Queue a rolling set of one-time notifications so monthly and longer intervals work on iOS.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const notifications: any[] = [];
    const profile = await getProfile();
    const dateReminders = getImportantDateNotifications(profile?.importantDates, new Date());
    dateReminders.forEach(({ dueItems, date }, index) => notifications.push({
      title: 'Important date coming up',
      body: dueItems.map(entry => `${entry.item} (${entry.nextOn})`).join(', '),
      id: 20000 + index,
      schedule: { on: { year: date.getFullYear(), month: date.getMonth() + 1, day: date.getDate(), hour: date.getHours(), minute: date.getMinutes() }, repeats: false },
      sound: 'default', foreground: true, actionTypeId: '', extra: null,
    }));
    settings.reminders.filter(r => r.enabled).forEach((r, index) => {
      const frequency = r.frequency ?? 'daily';
      const count = frequency === 'daily' ? 14 : frequency === 'weekly' ? 12 : frequency === 'monthly' ? 12 : frequency === 'quarterly' ? 4 : frequency === 'six-month' ? 2 : 1;
      occurrenceDates(r, count).forEach((date, occurrence) => notifications.push({
        title: 'NutriTrack Reminder', body: r.label, id: 1000 + index * 20 + occurrence,
        schedule: { on: { year: date.getFullYear(), month: date.getMonth() + 1, day: date.getDate(), hour: date.getHours(), minute: date.getMinutes() }, repeats: false },
        sound: 'default', foreground: true, actionTypeId: '', extra: null,
      }));
    });

    // Monday 11 AM, then Tuesday and Wednesday until a weight is entered this week.
    const now = new Date();
    const todayKey = getTodayKey();
    const day = now.getDay();
    const mondayOffset = day === 0 ? 1 : day >= 4 || (day === 3 && now.getHours() >= 11) ? 8 - day : 1 - day;
    const monday = new Date(now); monday.setDate(now.getDate() + mondayOffset); monday.setHours(0, 0, 0, 0);
    const mondayKey = `${monday.getFullYear()}-${String(monday.getMonth() + 1).padStart(2, '0')}-${String(monday.getDate()).padStart(2, '0')}`;
    const hasWeight = (await getAllWeightEntries()).some(entry => entry.dateKey >= mondayKey && entry.dateKey <= todayKey);
    if (!hasWeight) {
      for (let offset = 0; offset <= 2; offset++) {
        const date = new Date(monday); date.setDate(monday.getDate() + offset); date.setHours(11, 0, 0, 0);
        if (date > now) notifications.push({
          title: 'Log Your Weight', body: "It's time to record your weekly weight.", id: 100 + offset,
          schedule: { on: { year: date.getFullYear(), month: date.getMonth() + 1, day: date.getDate(), hour: 11, minute: 0 }, repeats: false },
          sound: 'default', foreground: true, actionTypeId: '', extra: null,
        });
      }
    }

    notifications.push({
      title: 'Weekly Report Ready', body: 'Check your nutrition summary for this week.', id: 90,
      schedule: { on: { weekday: 1, hour: 22, minute: 0 }, repeats: true },
      sound: 'default', foreground: true, actionTypeId: '', extra: null,
    });
    notifications.push({
      title: 'Weekly backup soon', body: 'Open NutriTrack to sync your data to Google Sheets.', id: 91,
      schedule: { on: { weekday: 1, hour: 23, minute: 28 }, repeats: true },
      sound: 'default', foreground: true, actionTypeId: '', extra: null,
    });
    await cancelNativeReminders();
    // Keep recurring reminders and the soonest one-time reminders within the iOS queue limit.
    const scheduledAt = ({ on, repeats }: typeof notifications[number]['schedule']) =>
      repeats ? 0 : new Date(on.year, on.month - 1, on.day, on.hour, on.minute).getTime();
    notifications.sort((a, b) => scheduledAt(a.schedule) - scheduledAt(b.schedule));
    notifications.splice(64);
    if (notifications.length > 0) {
      if (isCapacitorIos()) {
        await withTimeout(nativeBridge.scheduleReminders({ notifications }), 'Reminder scheduling');
      } else {
        const LocalNotifications = await getCapacitorNotifications();
        const pending = await LocalNotifications.getPending();
        if (pending.notifications.length > 0) {
          await LocalNotifications.cancel({ notifications: pending.notifications });
        }
        await withTimeout(LocalNotifications.schedule({ notifications }), 'Reminder scheduling');
      }
    }
  } catch (e) {
    console.warn('Failed to schedule native notifications:', e);
    throw e;
  }
}

async function cancelNativeReminders(): Promise<void> {
  try {
    if (isCapacitorIos()) {
      await withTimeout(nativeBridge.cancelReminders(), 'Reminder cancellation');
      return;
    }
    const LocalNotifications = await getCapacitorNotifications();
    const pending = await LocalNotifications.getPending();
    if (pending.notifications.length > 0) {
      await LocalNotifications.cancel({ notifications: pending.notifications });
    }
  } catch (e) {
    console.warn('Failed to cancel native notifications:', e);
  }
}

// ─── Web fallback (interval-based, only works while tab is open) ────
let intervalId: ReturnType<typeof setInterval> | null = null;

function showWebNotification(title: string, body: string): void {
  if ('Notification' in window && Notification.permission === 'granted') {
    new Notification(title, { body, icon: '/favicon.svg' });
  }
}

async function checkWebReminders(): Promise<void> {
  const settings = await getReminderSettings();
  if (!settings?.enabled) return;

  const now = new Date();
  const currentTime = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  const todayKey = getTodayKey();

  if (currentTime === IMPORTANT_DATE_REMINDER_TIME && localStorage.getItem('nutritrack_important_dates_reminded') !== todayKey) {
    const profile = await getProfile();
    const dueItems = getImportantDatesDue(profile?.importantDates, todayKey);
    if (dueItems.length > 0) {
      showWebNotification('Important date coming up', dueItems.map(entry => `${entry.item} (${entry.nextOn})`).join(', '));
      localStorage.setItem('nutritrack_important_dates_reminded', todayKey);
    }
  }

  if (settings.lastNotificationDate === todayKey && settings.lastNotificationTime === currentTime) return;

  for (const reminder of settings.reminders) {
    if (!reminder.enabled) continue;
    if (reminder.time !== currentTime) continue;

    const logs = await getFoodLogsByDate(todayKey);
    let body: string;
    if (logs.length === 0) {
      body = "You haven't logged any food today. Add your food items to track your calorie intake.";
    } else {
      const totalCal = logs.reduce((sum, l) => sum + (l.calorieSnapshot ?? 0), 0);
      body = `You've logged ${Math.round(totalCal)} kcal today. Update your food intake to keep your daily record complete.`;
    }

    showWebNotification('NutriTrack Reminder', body);
    await updateReminderSettings({
      lastNotificationDate: todayKey,
      lastNotificationTime: currentTime,
    });
  }
}

// ─── Public API ──────────────────────────────────────────────────────
export async function startReminderService(): Promise<void> {
  if (isCapacitorNative()) {
    await scheduleNativeReminders();
    return;
  }
  // Web fallback
  if (isWebPushConfigured || intervalId !== null) return;
  intervalId = setInterval(checkWebReminders, 60_000);
  checkWebReminders();
}

export async function stopReminderService(): Promise<void> {
  if (isCapacitorNative()) {
    await cancelNativeReminders();
    return;
  }
  if (intervalId !== null) {
    clearInterval(intervalId);
    intervalId = null;
  }
}

// Re-schedule after settings change
export async function rescheduleReminders(): Promise<void> {
  if (isCapacitorNative()) {
    await scheduleNativeReminders();
  }
}
