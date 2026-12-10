import { useEffect, useState } from 'react';
import { disconnectWebPush, enableWebPush, isDeviceSubscribed, prepareWebPush, supportsWebPush } from '../services/webPush';

export default function WebPushSettings({ userId, remindersEnabled }: { userId: string; remindersEnabled: boolean }) {
  const supported = supportsWebPush();
  const [registration, setRegistration] = useState<ServiceWorkerRegistration | null>(null);
  const [subscribed, setSubscribed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!supported) return;
    let active = true;
    void (async () => {
      const worker = await prepareWebPush();
      const enabled = await isDeviceSubscribed(worker, userId);
      if (!active) return;
      setRegistration(worker);
      setSubscribed(enabled);
    })().catch(() => {
      if (active) setError('Could not check notifications. Reopen Settings to try again.');
    });
    return () => { active = false; };
  }, [supported, userId]);

  async function toggle() {
    if (!registration) return;
    setBusy(true);
    setError('');
    try {
      if (subscribed) await disconnectWebPush(userId);
      else await enableWebPush(registration, userId);
      setSubscribed(!subscribed);
    } catch (cause) {
      setError(Notification.permission === 'denied'
        ? 'Allow NutriTrack notifications in your device settings, then try again.'
        : cause instanceof Error ? cause.message : 'Could not update notifications.');
    } finally {
      setBusy(false);
    }
  }

  if (!supported) return <p className="text-sm text-text-secondary">On iPhone, open NutriTrack from its Home Screen icon on iOS 16.4 or later to enable notifications.</p>;

  return (
    <div className="space-y-2 rounded-xl bg-bg-elevated p-3">
      <p className="text-xs text-text-secondary" role="status">
        {subscribed
          ? remindersEnabled ? 'This device can receive scheduled reminders while NutriTrack is closed.' : 'Notifications are enabled on this device. Turn on reminders above to schedule them.'
          : 'Enable notifications on this device to get scheduled reminders while NutriTrack is closed.'}
      </p>
      <button type="button" className="btn btn-secondary btn-sm" disabled={busy || !registration} onClick={() => void toggle()}>
        {busy ? 'Saving…' : subscribed ? 'Disable device notifications' : 'Enable device notifications'}
      </button>
      {error && <p role="alert" className="text-xs text-warning-yellow">{error}</p>}
    </div>
  );
}
