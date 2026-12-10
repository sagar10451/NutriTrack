import { useState, useEffect, useMemo } from 'react';
import { BarChart3, Droplets, TrendingUp, Scale, Dumbbell } from 'lucide-react';
import {
  ResponsiveContainer, LineChart, Line, BarChart, Bar, ComposedChart, XAxis, YAxis, CartesianGrid, Tooltip, ReferenceLine,
} from 'recharts';
import {
  getTodayKey, addDays, roundDisplay, formatAnalyticsDate,
  aggregateDailyNutrients, getDaysInRange, getNutrientUnit,
  calculateBMI, getBMICategory, calculateMaintenanceCalories,
} from '../utils/calculations';
import type { NutrientKey } from '../utils/calculations';
import { getFoodLogsByDateRange } from '../repositories/foodLogs';
import { getWaterLogsByDateRange } from '../repositories/waterLogs';
import { getAllWeightEntries } from '../repositories/weightEntries';
import { getExerciseLogsByDateRange } from '../repositories/exerciseLogs';
import { useProfile } from '../hooks/useProfile';
import EmptyState from '../components/EmptyState';
import type { ExerciseLogEntry, FoodLogEntry, WaterLogEntry, WeightEntry } from '../types';

export default function Analytics() {
  const { profile } = useProfile();
  const [range, setRange] = useState(7);
  const [tab, setTab] = useState<'calories' | 'nutrients' | 'water' | 'weight' | 'sdm' | 'exercise'>('calories');
  const [selectedNutrient, setSelectedNutrient] = useState<NutrientKey>('protein');
  const [foodLogs, setFoodLogs] = useState<FoodLogEntry[]>([]);
  const [waterLogs, setWaterLogs] = useState<WaterLogEntry[]>([]);
  const [weightEntries, setWeightEntries] = useState<WeightEntry[]>([]);
  const [exerciseLogs, setExerciseLogs] = useState<ExerciseLogEntry[]>([]);
  const [loading, setLoading] = useState(true);

  const today = getTodayKey();
  const startKey = addDays(today, -range + 1);

  useEffect(() => {
    (async () => {
      setLoading(true);
      const [fl, wl, we, ex] = await Promise.all([
        getFoodLogsByDateRange(startKey, today),
        getWaterLogsByDateRange(startKey, today),
        getAllWeightEntries(),
        getExerciseLogsByDateRange(startKey, today),
      ]);
      setFoodLogs(fl);
      setWaterLogs(wl);
      setWeightEntries(we);
      setExerciseLogs(ex);
      setLoading(false);
    })();
  }, [range, startKey, today]);

  const weeklyGoal = profile?.weightLossGoalKgPerWeek ?? 0.5;
  const maintenance = profile?.currentWeightKg ? calculateMaintenanceCalories(profile, profile.currentWeightKg) : null;
  const estimatedMaintenance = maintenance;
  const target = estimatedMaintenance === null ? 0 : Math.max(0, Math.round(estimatedMaintenance - weeklyGoal * 7700 / 7));
  const tolerance = profile?.calorieTolerance ?? 100;
  const waterTarget = profile?.dailyWaterTargetMl ?? 2500;
  const heightCm = profile?.heightCm ?? null;

  // Build daily calorie data
  const calorieData = useMemo(() => {
    const days = getDaysInRange(startKey, today);
    const foodByDate = new Map<string, FoodLogEntry[]>();
    for (const l of foodLogs) {
      const arr = foodByDate.get(l.dateKey) ?? [];
      arr.push(l);
      foodByDate.set(l.dateKey, arr);
    }
    return days.map(dk => {
      const entries = foodByDate.get(dk) ?? [];
      const nutrients = aggregateDailyNutrients(entries);
      const qualifies = nutrients.calories.total >= 1000;
      const exerciseCalories = exerciseLogs.filter(log => log.dateKey === dk).reduce((sum, log) => sum + log.caloriesBurned, 0);
      const dailyTarget = target + exerciseCalories;
      const label = formatAnalyticsDate(dk);
      return {
        dateKey: dk,
        label,
        calories: qualifies ? nutrients.calories.total : 0,
        exerciseCalories: qualifies ? exerciseCalories : 0,
        target: dailyTarget,
        deficit: qualifies && estimatedMaintenance !== null ? estimatedMaintenance + exerciseCalories - nutrients.calories.total : 0,
        protein: qualifies ? nutrients.protein.total : 0,
        carbs: qualifies ? nutrients.carbohydrates.total : 0,
        fat: qualifies ? nutrients.fat.total : 0,
        fibre: qualifies ? nutrients.fibre.total : 0,
        sugar: qualifies ? nutrients.sugar.total : 0,
        addedSugars: qualifies ? nutrients.addedSugars.total : 0,
        saturatedFat: qualifies ? nutrients.saturatedFat.total : 0,
        transFat: qualifies ? nutrients.transFat.total : 0,
        cholesterol: qualifies ? nutrients.cholesterol.total : 0,
        sodium: qualifies ? nutrients.sodium.total : 0,
        calcium: nutrients.calcium.count > 0 ? nutrients.calcium.total : null,
        hasData: qualifies,
      };
    });
  }, [foodLogs, exerciseLogs, startKey, today, estimatedMaintenance, target]);

  // Water data
  const waterData = useMemo(() => {
    const days = getDaysInRange(startKey, today);
    const waterByDate = new Map<string, number>();
    const qualifiedDates = new Set(calorieData.filter(day => day.hasData).map(day => day.dateKey));
    for (const l of waterLogs) {
      if (l.notes?.startsWith('SDM:') || !qualifiedDates.has(l.dateKey)) continue;
      waterByDate.set(l.dateKey, (waterByDate.get(l.dateKey) ?? 0) + l.amountMl);
    }
    return days.map(dk => {
      return {
        dateKey: dk,
        label: formatAnalyticsDate(dk),
        water: waterByDate.get(dk) ?? 0,
      };
    });
  }, [waterLogs, startKey, today, calorieData]);

  const sdmData = useMemo(() => {
    const counts = new Map<string, { S: number; D: number; M: number }>();
    const qualifiedDates = new Set(calorieData.filter(day => day.hasData).map(day => day.dateKey));
    for (const log of waterLogs) {
      if (!qualifiedDates.has(log.dateKey) || !log.notes?.startsWith('SDM:')) continue;
      const bucket = counts.get(log.dateKey) ?? { S: 0, D: 0, M: 0 };
      const key = log.notes.slice(4) as 'S' | 'D' | 'M';
      if (key in bucket) bucket[key]++;
      counts.set(log.dateKey, bucket);
    }
    return getDaysInRange(startKey, today).map(dateKey => ({ dateKey, label: formatAnalyticsDate(dateKey), ...(counts.get(dateKey) ?? { S: 0, D: 0, M: 0 }) }));
  }, [waterLogs, startKey, today, calorieData]);

  // Stats
  const calStats = useMemo(() => {
    const daysWithData = calorieData.filter(d => d.hasData);
    const total = daysWithData.reduce((s, d) => s + d.calories, 0);
    const avg = daysWithData.length > 0 ? total / daysWithData.length : 0;
    const onTrack = daysWithData.filter(d => d.calories >= d.target - tolerance && d.calories <= d.target + tolerance).length;
    const above = daysWithData.filter(d => d.calories > d.target + tolerance).length;
    const below = daysWithData.filter(d => d.calories < d.target - tolerance).length;
    const totalDeficit = maintenance === null ? null : roundDisplay(daysWithData.reduce((sum, day) => sum + day.deficit, 0));
    const startingWeight = [...weightEntries].filter(entry => entry.dateKey < startKey).sort((a, b) => b.dateKey.localeCompare(a.dateKey))[0]?.weightKg ?? null;
    const expectedWeight = startingWeight === null || totalDeficit === null ? null : roundDisplay(startingWeight - totalDeficit / 7700);
    return { daysLogged: daysWithData.length, avg: roundDisplay(avg), onTrack, above, below, totalDeficit, expectedWeight };
  }, [calorieData, target, tolerance, weightEntries, startKey, maintenance]);

  const waterStats = useMemo(() => {
    const daysWithWater = waterData.filter(d => d.water > 0);
    const total = daysWithWater.reduce((s, d) => s + d.water, 0);
    const avg = daysWithWater.length > 0 ? total / daysWithWater.length : 0;
    const daysOnTarget = daysWithWater.filter(d => d.water >= waterTarget).length;
    return { total, avg: roundDisplay(avg), daysOnTarget, daysLogged: daysWithWater.length };
  }, [waterData, waterTarget]);

  // Weight data
  const weightData = useMemo(() => {
    const qualifiedDates = new Set(calorieData.filter(day => day.hasData).map(day => day.dateKey));
    return weightEntries.filter(w => w.dateKey >= startKey && w.dateKey <= today && qualifiedDates.has(w.dateKey)).map(w => {
      return {
        label: formatAnalyticsDate(w.dateKey),
        weight: w.weightKg,
        bmi: heightCm ? calculateBMI(w.weightKg, heightCm) : null,
      };
    });
  }, [weightEntries, startKey, today, heightCm, calorieData]);

  const tabs = [
    { id: 'calories' as const, label: 'Calories', icon: BarChart3 },
    { id: 'nutrients' as const, label: 'Nutrients', icon: TrendingUp },
    { id: 'water' as const, label: 'Water', icon: Droplets },
    { id: 'weight' as const, label: 'Weight', icon: Scale },
    { id: 'sdm' as const, label: 'S / D / M', icon: BarChart3 },
    { id: 'exercise' as const, label: 'Exercise', icon: Dumbbell },
  ];

  if (loading) return <div className="text-center text-text-secondary py-20">Loading...</div>;

  const noData = !calorieData.some(day => day.hasData) && exerciseLogs.length === 0;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-bold text-text-primary">Analytics</h1>
        <select className="select w-auto max-w-[9rem] px-2 py-1 text-xs" value={range} onChange={e => setRange(Number(e.target.value))}>
          {[1, 2, 3, 4, 5, 6].map(days => <option key={days} value={days}>Last {days} {days === 1 ? 'day' : 'days'}</option>)}
          <option value={7}>Last 7 days</option>
          <option value={14}>Last 14 days</option>
          <option value={30}>Last 30 days</option>
          <option value={60}>Last 60 days</option>
          <option value={90}>Last 90 days</option>
          <option value={120}>Last 120 days</option>
          <option value={180}>Last 180 days</option>
          <option value={365}>Last 365 days</option>
          <option value={365}>Last 365 days</option>
        </select>
      </div>

      <div className="flex gap-2 overflow-x-auto">
        {tabs.map(t => (
          <button
            key={t.id}
            className={`btn btn-sm flex items-center gap-1.5 ${tab === t.id ? 'btn-primary' : 'btn-secondary'}`}
            onClick={() => setTab(t.id)}
          >
            <t.icon size={14} /> {t.label}
          </button>
        ))}
      </div>

      {noData ? (
        <EmptyState
          icon={<BarChart3 size={40} />}
          title="No analytics data"
          description="Start logging food, water, and weight to see analytics and trends."
        />
      ) : (
        <>
          {/* Calories Tab */}
          {tab === 'calories' && (
            <div className="space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 stat-grid">
                <StatCard label="Days logged" value={calStats.daysLogged} />
                <StatCard label="Avg kcal/day" value={calStats.avg} />
                <StatCard label="Total deficit" value={calStats.totalDeficit === null ? '—' : `${calStats.totalDeficit} kcal`} />
                <StatCard label="Expected weight" value={calStats.expectedWeight === null ? '—' : `${calStats.expectedWeight} kg`} />
                <StatCard label="On track" value={calStats.onTrack} color="#52D99F" />
                <StatCard label="Above target" value={calStats.above} color="#FF9E64" />
              </div>
              <div className="card card-violet" style={{ height: 300 }}>
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={calorieData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#2A3A50" />
                    <XAxis dataKey="label" tick={{ fill: '#A6B5C9', fontSize: 9 }} interval={Math.max(Math.ceil(range / 8) - 1, 0)} height={28} />
                    <YAxis tick={{ fill: '#A6B5C9', fontSize: 11 }} />
                    <Tooltip contentStyle={{ background: '#121C2B', border: '1px solid #344862', borderRadius: 12, color: '#F4F7FC' }} />
                    <Bar dataKey="calories" fill="#A78BFA" radius={[6, 6, 0, 0]} name="Calories (kcal)" />
                    <Line type="monotone" dataKey="target" stroke="#4DD9C5" strokeDasharray="5 5" dot={false} name="Daily target (kcal)" />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}

          {/* Nutrients Tab */}
          {tab === 'nutrients' && (
            <div className="space-y-4">
              <select
                className="select text-sm"
                value={selectedNutrient}
                onChange={e => setSelectedNutrient(e.target.value as NutrientKey)}
              >
                <option value="protein">Protein</option>
                <option value="carbohydrates">Carbohydrates</option>
                <option value="fat">Fat</option>
                <option value="fibre">Fibre</option>
                <option value="sugar">Sugar</option>
                <option value="addedSugars">Added Sugars</option>
                <option value="saturatedFat">Saturated Fat</option>
                <option value="transFat">Trans Fat</option>
                <option value="cholesterol">Cholesterol</option>
                <option value="sodium">Sodium</option>
                <option value="calcium">Calcium</option>
              </select>
              <div className="card card-teal" style={{ height: 300 }}>
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={calorieData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#2A3A50" />
                    <XAxis dataKey="label" tick={{ fill: '#A6B5C9', fontSize: 9 }} interval={Math.max(Math.ceil(range / 8) - 1, 0)} height={28} />
                    <YAxis tick={{ fill: '#A6B5C9', fontSize: 11 }} />
                    <Tooltip contentStyle={{ background: '#121C2B', border: '1px solid #344862', borderRadius: 12, color: '#F4F7FC' }} />
                    <Line
                      type="monotone"
                      dataKey={selectedNutrient === 'carbohydrates' ? 'carbs' : selectedNutrient}
                      stroke="#4DD9C5"
                      strokeWidth={2}
                      dot={false}
                      name={`${selectedNutrient} (${getNutrientUnit(selectedNutrient)})`}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}

          {/* Water Tab */}
          {tab === 'water' && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 stat-grid">
                <StatCard label="Days logged" value={waterStats.daysLogged} />
                <StatCard label="Avg ml/day" value={waterStats.avg} />
                <StatCard label="Target reached" value={waterStats.daysOnTarget} color="#4DD9C5" />
                <StatCard label="Total (L)" value={roundDisplay(waterStats.total / 1000)} />
              </div>
              <div className="card card-lime" style={{ height: 300 }}>
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={waterData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#2A3A50" />
                    <XAxis dataKey="label" tick={{ fill: '#A6B5C9', fontSize: 9 }} interval={Math.max(Math.ceil(range / 8) - 1, 0)} height={28} />
                    <YAxis tick={{ fill: '#A6B5C9', fontSize: 11 }} />
                    <Tooltip contentStyle={{ background: '#121C2B', border: '1px solid #344862', borderRadius: 12, color: '#F4F7FC' }} />
                    <ReferenceLine y={waterTarget} stroke="#4DD9C5" strokeDasharray="5 5" label={{ value: 'Target', fill: '#4DD9C5', fontSize: 11 }} />
                    <Bar dataKey="water" fill="#4DD9C5" radius={[6, 6, 0, 0]} name="Water (ml)" />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}

          {tab === 'sdm' && (
            <div className="space-y-4">
              <div className="grid grid-cols-3 gap-2">
                {(['S', 'D', 'M'] as const).map(letter => <div key={letter} className="card-elevated text-center"><p className="text-xs text-text-secondary">{letter} · last 7 days</p><p className="mt-1 text-xl font-bold">{sdmData.slice(-7).reduce((sum, day) => sum + day[letter], 0)}</p></div>)}
              </div>
              <div className="card card-teal" style={{ height: 300 }}>
                <ResponsiveContainer width="100%" height="100%"><BarChart data={sdmData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#2A3A50" />
                  <XAxis dataKey="label" tick={{ fill: '#A6B5C9', fontSize: 9 }} interval={Math.max(Math.ceil(range / 8) - 1, 0)} height={28} />
                  <YAxis allowDecimals={false} tick={{ fill: '#A6B5C9', fontSize: 11 }} />
                  <Tooltip contentStyle={{ background: '#121C2B', border: '1px solid #344862', borderRadius: 12, color: '#F4F7FC' }} />
                  <Bar dataKey="S" stackId="marks" fill="#A78BFA" /> <Bar dataKey="D" stackId="marks" fill="#4DD9C5" /> <Bar dataKey="M" stackId="marks" fill="#FF9E64" />
                </BarChart></ResponsiveContainer>
              </div>
              <p className="text-xs text-text-secondary">Only dates with at least 1,000 logged calories are included in Analytics.</p>
            </div>
          )}

          {/* Weight Tab */}
          {tab === 'weight' && (
            <div className="space-y-4">
              {weightData.length === 0 ? (
                <EmptyState
                  icon={<Scale size={40} />}
                  title="No weight records"
                  description="Record your weight in Profile & Settings to see weight and BMI trends."
                />
              ) : (
                <>
                  <div className="card card-blue" style={{ height: 300 }}>
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart data={weightData}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#2A3A50" />
                        <XAxis dataKey="label" tick={{ fill: '#A6B5C9', fontSize: 9 }} interval={Math.max(Math.ceil(weightData.length / 8) - 1, 0)} height={28} />
                        <YAxis tick={{ fill: '#A6B5C9', fontSize: 11 }} />
                        <Tooltip contentStyle={{ background: '#121C2B', border: '1px solid #344862', borderRadius: 12, color: '#F4F7FC' }} />
                        <Line type="monotone" dataKey="weight" stroke="#A78BFA" strokeWidth={3} dot={{ fill: '#A78BFA', strokeWidth: 0, r: 3 }} activeDot={{ r: 5 }} name="Weight (kg)" />
                        {weightData[0]?.bmi !== null && <Line type="monotone" dataKey="bmi" stroke="#4DD9C5" strokeWidth={3} dot={{ fill: '#4DD9C5', strokeWidth: 0, r: 3 }} activeDot={{ r: 5 }} name="BMI" />}
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                  {heightCm && weightData.length > 0 && weightData[weightData.length - 1].bmi !== null && (
                    <div className="card card-rose">
                      <p className="text-sm text-text-secondary">
                        Latest BMI: <span className="text-text-primary font-semibold">{weightData[weightData.length - 1].bmi}</span>
                        {' '}({getBMICategory(weightData[weightData.length - 1].bmi!)})
                      </p>
                      <p className="text-xs text-text-secondary mt-1">BMI is an estimate calculated from your current height ({heightCm} cm). It is not a medical diagnosis.</p>
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {tab === 'exercise' && (() => {
            const exerciseByDay = getDaysInRange(startKey, today).map(dateKey => ({
              dateKey,
              label: formatAnalyticsDate(dateKey),
              calories: exerciseLogs.filter(log => log.dateKey === dateKey).reduce((sum, log) => sum + log.caloriesBurned, 0),
              activities: exerciseLogs.filter(log => log.dateKey === dateKey),
            }));
            const daysWithExercise = exerciseByDay.filter(day => day.activities.length > 0);
            return <div className="space-y-4">
              {!daysWithExercise.length ? <EmptyState icon={<Dumbbell size={40}/>} title="No exercise logged" description="Exercise entries from the Dashboard will appear here."/> : <>
                <div className="grid grid-cols-2 gap-3"><StatCard label="Days with exercise" value={daysWithExercise.length}/><StatCard label="Exercise calories" value={`${daysWithExercise.reduce((sum, day) => sum + day.calories, 0)} kcal`} color="#FF9E64"/></div>
                <div className="card card-amber" style={{ height: 300 }}><ResponsiveContainer width="100%" height="100%"><BarChart data={exerciseByDay}><CartesianGrid strokeDasharray="3 3" stroke="#2A3A50"/><XAxis dataKey="label" tick={{ fill: '#A6B5C9', fontSize: 9 }} interval={Math.max(Math.ceil(range / 8) - 1, 0)} height={28}/><YAxis tick={{ fill: '#A6B5C9', fontSize: 11 }}/><Tooltip contentStyle={{ background: '#121C2B', border: '1px solid #344862', borderRadius: 12, color: '#F4F7FC' }}/><Bar dataKey="calories" fill="#FF9E64" radius={[6, 6, 0, 0]} name="Exercise (kcal)"/></BarChart></ResponsiveContainer></div>
                <div className="space-y-2">{daysWithExercise.slice().reverse().map(day => <div key={day.dateKey} className="card card-amber"><div className="mb-2 flex items-center justify-between"><span className="text-sm font-medium text-text-primary">{new Date(`${day.dateKey}T12:00:00`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })}</span><span className="text-xs text-warning-orange">{day.calories} kcal</span></div>{day.activities.map(entry => <div key={entry.id} className="flex justify-between py-1 text-sm"><span>{entry.name}</span><span className="text-text-secondary">{entry.caloriesBurned} kcal</span></div>)}</div>)}</div>
              </>}
            </div>;
          })()}
        </>
      )}
    </div>
  );
}

function StatCard({ label, value, color }: { label: string; value: number | string; color?: string }) {
  return (
    <div className="card-elevated text-center">
      <p className="text-xs text-text-secondary">{label}</p>
      <p className="text-xl font-bold mt-0.5" style={color ? { color } : undefined}>{value}</p>
    </div>
  );
}
