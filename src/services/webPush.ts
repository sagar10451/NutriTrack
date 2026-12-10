import { Capacitor } from '@capacitor/core';
import { supabase } from './supabase';

const publicKey = import.meta.env.VITE_WEB_PUSH_PUBLIC_KEY?.trim();
const subscriptionTable = 'web_push_subscriptions';

export const isWebPushConfigured = Boolean(publicKey && supabase) && !Capacitor.isNativePlatform();

export function supportsWebPush(): boolean {
  return window.isSecureContext && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
}

export async function prepareWebPush(): Promise<ServiceWorkerRegistration> {
  await navigator.serviceWorker.register('/push-worker.js');
  return navigator.serviceWorker.ready;
}

export async function isDeviceSubscribed(registration: ServiceWorkerRegistration, userId: string): Promise<boolean> {
  const subscription = await registration.pushManager.getSubscription();
  if (!subscription || !supabase) return false;
  const { data, error } = await supabase.from(subscriptionTable).select('time_zone')
    .eq('endpoint', subscription.endpoint).eq('user_id', userId).maybeSingle();
  if (error) throw error;
  if (!data) return false;
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  if (data.time_zone !== timeZone) {
    const { error: updateError } = await supabase.from(subscriptionTable).update({ time_zone: timeZone })
      .eq('endpoint', subscription.endpoint).eq('user_id', userId);
    if (updateError) throw updateError;
  }
  return true;
}

export async function refreshWebPushDevice(userId: string): Promise<void> {
  if (!isWebPushConfigured || !supportsWebPush()) return;
  const registration = await navigator.serviceWorker.getRegistration();
  if (registration) await isDeviceSubscribed(registration, userId);
}

export async function enableWebPush(registration: ServiceWorkerRegistration, userId: string): Promise<void> {
  if (!supabase || !publicKey) throw new Error('Web Push has not been configured.');
  // Call subscribe directly from the button click so Safari can show its permission prompt.
  const bytes = atob(publicKey.replace(/-/g, '+').replace(/_/g, '/'));
  const subscription = await registration.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: Uint8Array.from(bytes, char => char.charCodeAt(0)),
  });
  const { keys } = subscription.toJSON();
  if (!keys?.p256dh || !keys.auth) throw new Error('The browser did not provide notification keys.');
  const { error } = await supabase.from(subscriptionTable).upsert({
    user_id: userId,
    endpoint: subscription.endpoint,
    p256dh: keys.p256dh,
    auth: keys.auth,
    time_zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
  }, { onConflict: 'endpoint' });
  if (error) throw new Error('Could not save notifications for this device. Try again.');
}

export async function disconnectWebPush(userId: string): Promise<void> {
  if (!isWebPushConfigured || !supabase || !('serviceWorker' in navigator)) return;
  const registration = await navigator.serviceWorker.getRegistration();
  const subscription = await registration?.pushManager?.getSubscription();
  if (!subscription) return;
  const client = supabase;
  const results = await Promise.allSettled([
    subscription.unsubscribe(),
    (async () => {
      const { error } = await client.from(subscriptionTable).delete()
        .eq('endpoint', subscription.endpoint).eq('user_id', userId);
      if (error) throw error;
    })(),
  ]);
  if (results.every(result => result.status === 'rejected')) throw new Error('Could not turn off notifications. Try again.');
}
