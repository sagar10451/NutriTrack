import { Capacitor } from '@capacitor/core';
import { nativeBridge } from './nativeBridge';

export async function connectAppleHealth(): Promise<boolean> {
  if (Capacitor.getPlatform() !== 'ios') return false;
  const result = await nativeBridge.requestHealthAuthorization();
  return result.available;
}

export async function readTodaySteps(): Promise<{ available: boolean; hasData: boolean; steps: number }> {
  if (Capacitor.getPlatform() !== 'ios') return { available: false, hasData: false, steps: 0 };
  return nativeBridge.getTodaySteps();
}
