import { useEffect, useState } from 'react';
import { enableWebPush, isDeviceSubscribed, prepareWebPush, supportsWebPush } from '../services/webPush';

export function ReminderSwitch({ enabled, disabled, onToggle }: {
  enabled: boolean;
  disabled?: boolean;
  onToggle: () => void;
}) {
  return (
    <div className="flex items-center justify-between rounded-xl bg-bg-elevated px-4 py-3">
      <span className="text-sm font-medium text-text-primary">Enable reminders</span>
      <button
        type="button"
        className={`settings-switch ${enabled ? 'settings-switch-on' : ''}`}
        disabled={disabled}
        onClick={onToggle}
        role="switch"
        aria-checked={enabled}
        aria-label="Enable reminders"
      >
        <span className="settings-switch-thumb" />
      </button>
    </div>
  );
}

export default function WebPushSettings({ userId, remindersEnabled, onRemindersChange }: {
  userId: string;
  remindersEnabled: boolean;
  onRemindersChange: (enabled: boolean) => Promise<void>;
}) {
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
      let enabled = Notification.permission === 'granted' && await isDeviceSubscribed(worker, userId);
      if (active && remindersEnabled && !enabled && Notification.permission === 'granted') {
        // Reuse an existing OS permission. If the browser requires a tap, the switch stays available.
        enabled = await enableWebPush(worker, userId).then(() => true, () => false);
      }
      if (!active) return;
      setRegistration(worker);
      setSubscribed(enabled);
    })().catch(() => {
      if (active) setError('Could not check notifications. Reopen Settings to try again.');
    });
    return () => { active = false; };
  }, [supported, userId, remindersEnabled]);

  const enabled = remindersEnabled && (!supported || subscribed);
  async function toggle() {
    setBusy(true);
    setError('');
    try {
      if (!enabled && supported && !subscribed && registration) {
        // Subscribe before awaiting the account update to preserve Safari's user gesture.
        await enableWebPush(registration, userId);
        setSubscribed(true);
      }
      await onRemindersChange(!enabled);
    } catch (cause) {
      setError(supported && Notification.permission === 'denied'
        ? 'Allow NutriTrack notifications in your device settings, then try again.'
        : cause instanceof Error ? cause.message : 'Could not update notifications.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-2">
      <ReminderSwitch enabled={enabled} disabled={busy || (supported && !registration)} onToggle={() => void toggle()} />
      {!supported && <p className="text-xs text-text-secondary">On iPhone, open NutriTrack from its Home Screen icon to receive notifications.</p>}
      {error && <p role="alert" className="text-xs text-warning-yellow">{error}</p>}
    </div>
  );
}
