import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { liveQuery } from 'dexie';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { getSdmTrackingLogs, restartSdmStreak } from '../repositories/waterLogs';
import type { WaterLogEntry } from '../types';
import { addDays, formatDateKey, getDaysInRange, parseDateKey } from '../utils/calculations';
import { getSdmStreak, SDM_METRICS, type SdmMetric, type SdmStreak } from '../utils/sdmStreaks';
import Modal from './Modal';
import ConfirmDialog from './ConfirmDialog';

const weekdays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

function StreakCalendar({ streak, today }: { streak: SdmStreak; today: string }) {
  const [month, setMonth] = useState(today.slice(0, 7));
  const { startedOn, loggedDays, restartDays } = streak;
  if (!startedOn) return <p className="py-4 text-sm text-text-secondary">Start this streak to see its history.</p>;

  const first = parseDateKey(`${month}-01`);
  const nextMonth = formatDateKey(new Date(first.getFullYear(), first.getMonth() + 1, 1));
  const previousMonth = formatDateKey(new Date(first.getFullYear(), first.getMonth() - 1, 1));
  const days = getDaysInRange(`${month}-01`, addDays(nextMonth, -1));
  const leadingSpaces = (first.getDay() + 6) % 7;

  return (
    <>
      <div className="mb-2 flex items-center justify-between">
        <button type="button" className="btn-ghost rounded-lg p-2" aria-label="Previous month" disabled={month <= startedOn.slice(0, 7)} onClick={() => setMonth(previousMonth.slice(0, 7))}><ChevronLeft size={18} /></button>
        <h3 className="text-sm font-semibold" aria-live="polite">{first.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</h3>
        <button type="button" className="btn-ghost rounded-lg p-2" aria-label="Next month" disabled={month >= today.slice(0, 7)} onClick={() => setMonth(nextMonth.slice(0, 7))}><ChevronRight size={18} /></button>
      </div>
      <div className="grid grid-cols-7 gap-1.5 text-center">
        {weekdays.map(day => <span key={day} className="text-[0.7rem] text-text-secondary">{day}</span>)}
        {Array.from({ length: leadingSpaces }, (_, index) => <span key={index} aria-hidden="true" />)}
        {days.map(day => {
          const tracked = day >= startedOn && day <= today;
          const logged = tracked && loggedDays.has(day);
          const restarted = tracked && restartDays.has(day);
          const label = logged ? 'Entry logged' : restarted ? 'Started or reset' : tracked ? 'No entry' : 'Outside tracking';
          const tone = logged ? 'bg-warning-orange/15 text-warning-orange'
            : restarted ? 'bg-accent-primary/15 text-accent-primary'
            : tracked ? 'bg-accent-secondary/10 text-accent-secondary' : 'text-text-secondary/50';
          return (
            <time key={day} dateTime={day} title={label} aria-current={day === today ? 'date' : undefined} className={`relative flex h-9 items-center justify-center rounded-md text-xs tabular-nums ${tone} ${day === today ? 'ring-1 ring-inset ring-border' : ''}`}>
              {Number(day.slice(-2))}
              <span className="sr-only"> {label}</span>
              {(logged || restarted) && <span aria-hidden="true" className="absolute bottom-0.5 text-[0.55rem] leading-none">{logged ? '•' : '↻'}</span>}
            </time>
          );
        })}
      </div>
      <p className="mt-3 flex flex-wrap gap-x-3 gap-y-1 text-xs text-text-secondary">
        <span><span aria-hidden="true" className="text-warning-orange">• </span>Entry logged</span>
        <span><span aria-hidden="true" className="text-accent-primary">↻ </span>Start or reset</span>
        <span><span aria-hidden="true" className="text-accent-secondary">■ </span>No entry</span>
      </p>
    </>
  );
}

export default function SdmStreaks({ today }: { today: string }) {
  const [logs, setLogs] = useState<WaterLogEntry[] | null>(null);
  const [saving, setSaving] = useState<SdmMetric | null>(null);
  const [error, setError] = useState('');
  const [history, setHistory] = useState<SdmMetric | null>(null);
  const [resetMetric, setResetMetric] = useState<SdmMetric | null>(null);

  useEffect(() => {
    const subscription = liveQuery(getSdmTrackingLogs).subscribe({
      next: setLogs,
      error: () => setError('Could not load streaks.'),
    });
    return () => subscription.unsubscribe();
  }, []);

  const streaks = useMemo(() => ({
    S: getSdmStreak(logs ?? [], 'S', today),
    D: getSdmStreak(logs ?? [], 'D', today),
    M: getSdmStreak(logs ?? [], 'M', today),
  }), [logs, today]);
  const startedMetric = SDM_METRICS.find(metric => streaks[metric].startedOn);

  async function restart(metric: SdmMetric) {
    setSaving(metric);
    setError('');
    try {
      await restartSdmStreak(metric);
    } catch {
      setError(`Could not save the ${metric} streak. Try again.`);
    } finally {
      setSaving(null);
    }
  }

  return (
    <section aria-label="S, D, and M streaks" className="mt-2 rounded-lg border border-accent-secondary/20 bg-accent-secondary/5 p-2.5">
      <div className="mb-2 flex items-center justify-between gap-2">
        <h3 className="text-xs font-semibold text-text-primary">Streaks</h3>
        {startedMetric && <button type="button" className="btn-ghost rounded-md px-1.5 py-1 text-xs" onClick={() => setHistory(startedMetric)}>View history</button>}
      </div>
      <div className="grid grid-cols-3 divide-x divide-border text-center">
        {SDM_METRICS.map(metric => {
          const { startedOn, current, best } = streaks[metric];
          const action = startedOn ? 'Reset' : 'Start';
          return (
            <div key={metric} className="min-w-0 space-y-1 px-1">
              <p className="text-xs font-semibold text-text-secondary">{metric}</p>
              <output aria-label={`${metric} current streak`} className="block text-lg font-semibold leading-tight tabular-nums text-accent-secondary">
                {startedOn ? <>{current} <span className="text-xs font-medium">{current === 1 ? 'day' : 'days'}</span></> : '—'}
              </output>
              <p className="text-xs text-text-secondary">Best {startedOn ? `${best} ${best === 1 ? 'day' : 'days'}` : '—'}</p>
              <button type="button" className="btn-ghost min-h-9 rounded-md px-2 text-xs font-semibold" aria-label={`${action} ${metric} streak`} disabled={!logs || saving !== null} onClick={() => {
                if (startedOn) setResetMetric(metric);
                else void restart(metric);
              }}>
                {saving === metric ? 'Saving…' : action}
              </button>
            </div>
          );
        })}
      </div>
      {error && <p role="alert" className="mt-2 text-xs text-danger">{error}</p>}
      {resetMetric && createPortal(
        <ConfirmDialog
          open
          title={`Reset ${resetMetric} streak?`}
          message="This will restart your current streak at 0 days today."
          confirmLabel="Reset streak"
          onClose={() => setResetMetric(null)}
          onConfirm={() => void restart(resetMetric)}
          danger
        />,
        document.body,
      )}
      {history && createPortal(
        <Modal open title="Streak history" onClose={() => setHistory(null)} overlayClassName="safe-area-modal-overlay">
          <div className="mb-3 grid grid-cols-3 gap-1 rounded-lg bg-bg-elevated p-1">
            {SDM_METRICS.map(metric => (
              <button type="button" key={metric} aria-pressed={history === metric} className={`rounded-md py-2 text-sm font-semibold ${history === metric ? 'bg-accent-secondary/15 text-accent-secondary' : 'text-text-secondary'}`} onClick={() => setHistory(metric)}>{metric}</button>
            ))}
          </div>
          <StreakCalendar key={history} streak={streaks[history]} today={today} />
        </Modal>,
        document.body,
      )}
    </section>
  );
}
