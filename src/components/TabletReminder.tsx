import { useEffect, useState } from 'react';
import { liveQuery } from 'dexie';
import { Check, Pill } from 'lucide-react';
import { getProfile, updateProfile } from '../repositories/profile';
import { addDays, getTodayKey } from '../utils/calculations';

export default function TabletReminder({ today }: { today: string }) {
  const [lastDone, setLastDone] = useState<string | null>();
  const [activateEarly, setActivateEarly] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const subscription = liveQuery(getProfile).subscribe({
      next: profile => setLastDone(profile?.tabletLastDone ?? null),
      error: () => setError('Could not load the tablet reminder.'),
    });
    return () => subscription.unsubscribe();
  }, []);

  async function markDone() {
    setSaving(true);
    setError('');
    try {
      const doneOn = getTodayKey();
      await updateProfile({ tabletLastDone: doneOn });
      setLastDone(doneOn);
      setActivateEarly('');
    } catch {
      setError('Could not save the tablet entry. Try again.');
    } finally {
      setSaving(false);
    }
  }

  if (lastDone === undefined) return error ? <p role="alert" className="text-sm text-danger">{error}</p> : null;
  const doneToday = lastDone !== null && lastDone >= today;
  const due = !lastDone || today >= addDays(lastDone, 2);
  const early = activateEarly === today && !doneToday;

  if (!due && !early) return doneToday ? null : (
    <button type="button" className="btn btn-ghost btn-sm" onClick={() => setActivateEarly(today)}>
      <Pill size={16} /> Log tablet early
    </button>
  );

  return (
    <section className="card card-teal tablet-reminder flex flex-wrap items-center justify-between gap-3" aria-label="Tablet reminder">
      <h2 className="flex items-center gap-2 text-sm font-semibold"><Pill size={18} className="text-accent-secondary" /> {early ? 'Log tablet' : 'Eat Tablet'}</h2>
      <div className="flex items-center gap-2">
        {early && <button type="button" className="btn btn-ghost btn-sm" onClick={() => setActivateEarly('')} disabled={saving}>Cancel</button>}
        <button type="button" className="btn btn-primary btn-sm" aria-label="Mark tablet done" onClick={() => void markDone()} disabled={saving}><Check size={16} /> {saving ? 'Saving…' : 'Done'}</button>
      </div>
      {error && <p role="alert" className="w-full text-xs text-danger">{error}</p>}
    </section>
  );
}
