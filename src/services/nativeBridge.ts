import { registerPlugin } from '@capacitor/core';

export interface NutriTrackNativeBridge {
  requestAuthorization(): Promise<{ granted: boolean }>;
  scheduleTest(): Promise<void>;
  scheduleReminders(options: { notifications: any[] }): Promise<{ scheduled: number }>;
  cancelReminders(): Promise<void>;
  checkICloud(): Promise<{ available: boolean; message?: string }>;
  readICloudBackup(): Promise<{ exists: boolean; data: string }>;
  writeICloudBackup(options: { data: string }): Promise<{ saved: boolean }>;
  requestHealthAuthorization(): Promise<{ available: boolean }>;
  getTodaySteps(): Promise<{ available: boolean; hasData: boolean; steps: number }>;
  getProvisioningProfileExpiration(): Promise<{ expirationDate: number | null }>;
}

export const nativeBridge = registerPlugin<NutriTrackNativeBridge>('NutriTrackNotifications');
