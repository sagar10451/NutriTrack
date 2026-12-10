import { useState, useEffect } from 'react';
import { Calendar, ChevronDown, Utensils, Droplets, Dumbbell, Check } from 'lucide-react';
import { getTodayKey, addDays, formatDisplayDate, roundDisplay, roundProtein, getCalorieStatus, getStatusColor, getDaysInRange } from '../utils/calculations';
import { aggregateDailyNutrients } from '../utils/calculations';
import { getFoodLogsByDateRange } from '../repositories/foodLogs';
import { getWaterLogsByDateRange } from '../repositories/waterLogs';
import { useProfile } from '../hooks/useProfile';
import EmptyState from '../components/EmptyState';
import type { FoodLogEntry, WaterLogEntry } from '../types';
import { getExerciseLogsByDateRange } from '../repositories/exerciseLogs';
import { getDailyNotesByDateRange, savePerfectDay } from '../repositories/dailyNotes';

interface DaySummary {
  dateKey: string;
  foodLogs: FoodLogEntry[];
  waterLogs: WaterLogEntry[];
  totalCalories: number;
  totalProtein: number;
  totalCalcium: number | null;
  totalFluidMl: number;
  hasData: boolean;
  perfect: boolean;
  exerciseNames: string[];
}

export default function HistoryPage() {
  const { profile } = useProfile();
  const [range, setRange] = useState(30);
  const [expandedDay, setExpandedDay] = useState<string | null>(null);
  const [dailyData, setDailyData] = useState<DaySummary[]>([]);
  const [loading, setLoading] = useState(true);

  const today = getTodayKey();
  const startKey = addDays(today, -range + 1);

  useEffect(() => {
    (async () => {
      setLoading(true);
      const [foodLogs, waterLogs, exerciseLogs, dayNotes] = await Promise.all([
        getFoodLogsByDateRange(startKey, today),
        getWaterLogsByDateRange(startKey, today),
        getExerciseLogsByDateRange(startKey, today),
        getDailyNotesByDateRange(startKey, today),
      ]);
      const noteByDate = new Map(dayNotes.filter(Boolean).map(entry => [entry!.dateKey, entry!]));

      const foodByDate = new Map<string, FoodLogEntry[]>();
      for (const log of foodLogs) {
        const arr = foodByDate.get(log.dateKey) ?? [];
        arr.push(log);
        foodByDate.set(log.dateKey, arr);
      }

      const waterByDate = new Map<string, WaterLogEntry[]>();
      for (const log of waterLogs) {
        if (log.notes?.startsWith('SDM:')) continue;
        const arr = waterByDate.get(log.dateKey) ?? [];
        arr.push(log);
        waterByDate.set(log.dateKey, arr);
      }

      const days = getDaysInRange(startKey, today);
      const summaries: DaySummary[] = days.map(dk => {
        const fl = foodByDate.get(dk) ?? [];
        const wl = waterByDate.get(dk) ?? [];
        const nutrients = aggregateDailyNutrients(fl);
        return {
          dateKey: dk,
          foodLogs: fl,
          waterLogs: wl,
          totalCalories: nutrients.calories.total,
          totalProtein: nutrients.protein.total,
          totalCalcium: nutrients.calcium.count > 0 ? nutrients.calcium.total : null,
          totalFluidMl: wl.reduce((s, w) => s + w.amountMl, 0) + fl.reduce((s, log) => s + (log.fluidAmountMl ?? 0), 0),
          hasData: fl.length > 0 || wl.length > 0 || exerciseLogs.some(log => log.dateKey === dk) || noteByDate.get(dk)?.perfect === true,
          perfect: noteByDate.get(dk)?.perfect ?? false,
          exerciseNames: exerciseLogs.filter(log => log.dateKey === dk).map(log => log.name),
        };
      }).reverse();

      setDailyData(summaries);
      setLoading(false);
    })();
  }, [range, startKey, today]);

  const target = profile?.dailyCalorieTarget ?? 0;
  const tolerance = profile?.calorieTolerance ?? 100;
  const orangePct = profile?.orangeThresholdPercentage ?? 110;
  const hasAnyData = dailyData.some(d => d.hasData);

  if (loading) return <div className="text-center text-text-secondary py-20">Loading...</div>;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-bold text-text-primary">History</h1>
        <select className="select w-auto max-w-[9rem] px-2 py-1 text-xs" value={range} onChange={e => setRange(Number(e.target.value))}>
          <option value={7}>Last 7 days</option>
          <option value={14}>Last 14 days</option>
          <option value={30}>Last 30 days</option>
          <option value={60}>Last 60 days</option>
          <option value={90}>Last 90 days</option>
          <option value={120}>Last 120 days</option>
          <option value={180}>Last 180 days</option>
          <option value={365}>Last 365 days</option>
        </select>
      </div>

      {!hasAnyData ? (
        <EmptyState
          icon={<Calendar size={40} />}
          title="No history yet"
          description="Your food and fluid logs will appear here once you start tracking."
        />
      ) : (
        <div className="space-y-2">
          {dailyData.map((day, index) => {
            const status = day.hasData && day.foodLogs.length > 0
              ? getCalorieStatus(day.totalCalories, target, tolerance, orangePct, true)
              : 'neutral';
            const isExpanded = expandedDay === day.dateKey;

            return (
              <div key={day.dateKey} className={`card ${['card-violet', 'card-teal', 'card-blue', 'card-amber', 'card-rose', 'card-lime'][index % 6]}`}>
                <div className="flex items-center gap-2">
                  <button
                  className="min-w-0 flex-1 flex items-center justify-between text-left"
                  onClick={() => setExpandedDay(isExpanded ? null : day.dateKey)}
                  aria-expanded={isExpanded}
                >
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium text-text-primary">{formatDisplayDate(day.dateKey)}</p>
                    {day.hasData ? (
                      <div className="flex gap-3 mt-0.5 text-xs">
                        <span style={{ color: getStatusColor(status) }}>
                          {day.foodLogs.length > 0 ? `${roundDisplay(day.totalCalories)} kcal · ${roundProtein(day.totalProtein)} g protein` : ''}
                        </span>
                        {day.totalFluidMl > 0 && (
                          <span className="text-accent-secondary">{day.totalFluidMl} ml fluids</span>
                        )}
                      </div>
                    ) : (
                      <p className="text-xs text-text-secondary mt-0.5">No data logged</p>
                    )}
                  </div>
                  </button>
                  <div className="flex shrink-0 items-center gap-2">
                    {day.exerciseNames.length > 0 && <span title={`Exercise logged: ${day.exerciseNames.join(', ')}`} className="inline-flex items-center gap-1 rounded-lg bg-bg-elevated px-2 py-1 text-xs text-accent-secondary"><Dumbbell size={13}/><Check size={13}/></span>}
                    <label className="flex items-center gap-1.5 text-xs text-text-secondary" title="I logged everything for this day">
                      <input type="checkbox" checked={day.perfect} onChange={async event => {
                        const checked = event.target.checked;
                        setDailyData(previous => previous.map(item => item.dateKey === day.dateKey ? { ...item, perfect: checked, hasData: item.hasData || checked } : item));
                        await savePerfectDay(day.dateKey, checked);
                      }} aria-label={`Mark ${formatDisplayDate(day.dateKey)} as Perfect`} />
                      Perfect
                    </label>
                  </div>
                  <button className="btn-ghost p-1" onClick={() => setExpandedDay(isExpanded ? null : day.dateKey)} aria-label={`${isExpanded ? 'Collapse' : 'Expand'} ${formatDisplayDate(day.dateKey)}`}><ChevronDown size={16} className={`text-text-secondary transition-transform ${isExpanded ? 'rotate-180' : ''}`} /></button>
                </div>

                {isExpanded && day.hasData && (
                  <div className="mt-3 pt-3 border-t border-border space-y-2">
                    {day.foodLogs.length > 0 && (
                      <div>
                        <p className="text-xs text-text-secondary font-medium mb-1 flex items-center gap-1"><Utensils size={12} /> Food entries</p>
                        {day.totalCalcium !== null && <p className="mb-1 text-xs text-accent-secondary">{roundDisplay(day.totalCalcium)} mg calcium</p>}
                        {day.foodLogs.map(log => (
                          <div key={log.id} className="flex justify-between text-sm py-1">
                            <span className="text-text-primary">{log.foodNameSnapshot} × {log.quantity} {log.unit}</span>
                            <span className="text-text-secondary">{log.calorieSnapshot !== null ? `${roundDisplay(log.calorieSnapshot)} kcal` : '–'}{log.proteinSnapshot !== null ? ` · ${roundProtein(log.proteinSnapshot)} g protein` : ''}</span>
                          </div>
                        ))}
                      </div>
                    )}
                    {day.exerciseNames.length > 0 && <div className="rounded-lg bg-bg-elevated px-3 py-2 text-sm text-accent-secondary"><Dumbbell size={13} className="mr-1 inline"/>Exercise: {day.exerciseNames.join(', ')}</div>}
                    {day.waterLogs.length > 0 && (
                      <div>
                        <p className="text-xs text-text-secondary font-medium mb-1 flex items-center gap-1"><Droplets size={12} /> Water entries</p>
                        {day.waterLogs.map(log => (
                          <div key={log.id} className="text-sm py-1 text-text-primary">{log.amountMl} ml</div>
                        ))}
                      </div>
                    )}
                    {day.foodLogs.some(log => (log.fluidAmountMl ?? 0) > 0) && (
                      <div>
                        <p className="text-xs text-text-secondary font-medium mb-1 flex items-center gap-1"><Droplets size={12} /> Other fluid entries</p>
                        {day.foodLogs.filter(log => (log.fluidAmountMl ?? 0) > 0).map(log => (
                          <div key={log.id} className="flex justify-between text-sm py-1 text-text-primary">
                            <span>{log.foodNameSnapshot}</span>
                            <span className="text-text-secondary">{log.fluidAmountMl} ml</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
