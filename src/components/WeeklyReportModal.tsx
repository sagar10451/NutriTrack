import { useState } from 'react';
import Modal from './Modal';
import type { WeeklyReport } from '../hooks/useSmartReminders';
import { formatDisplayDate, roundDisplay } from '../utils/calculations';
import { ChevronDown, TrendingUp } from 'lucide-react';

interface WeeklyReportModalProps {
  open: boolean;
  onClose: () => void;
  report: WeeklyReport | null;
  loading: boolean;
}

export default function WeeklyReportModal({ open, onClose, report, loading }: WeeklyReportModalProps) {
  const [expandedDay, setExpandedDay] = useState<string | null>(null);

  if (!open) return null;

  return (
    <Modal open={open} onClose={onClose} title="Weekly Report">
      {loading ? (
        <p className="text-text-secondary text-sm text-center py-8">Loading report...</p>
      ) : !report ? (
        <p className="text-text-secondary text-sm text-center py-8">No data available.</p>
      ) : (
        <div className="space-y-4">
          {/* Period */}
          <p className="text-xs text-text-secondary text-center">
            {formatDisplayDate(report.startKey)} — {formatDisplayDate(report.endKey)}
          </p>

          {/* Averages */}
          <div className="card-elevated card-violet">
            <p className="text-xs text-text-secondary font-medium mb-2 flex items-center gap-1">
              <TrendingUp size={12} /> Weekly Averages
            </p>
            <div className="grid grid-cols-3 gap-3">
              <AvgItem label="Calories" value={`${report.avgCalories} kcal`} />
              <AvgItem label="Protein" value={`${report.avgProtein} g`} />
              <AvgItem label="Carbs" value={`${report.avgCarbs} g`} />
              <AvgItem label="Fat" value={`${report.avgFat} g`} />
              <AvgItem label="Water" value={`${report.avgWaterMl} ml`} accent />
              <AvgItem label="Days logged" value={`${report.totalDaysLogged}`} />
            </div>
          </div>

          {/* Daily breakdown */}
          <div>
            <p className="text-xs text-text-secondary font-medium mb-2">Daily Breakdown</p>
            <div className="space-y-1">
              {report.days.map((day, index) => {
                const isExpanded = expandedDay === day.dateKey;
                const cardAccent = ['card-teal', 'card-blue', 'card-amber', 'card-rose', 'card-lime', 'card-violet'][index % 6];
                return (
                  <div key={day.dateKey} className={`card-elevated ${cardAccent} py-2 px-3`}>
                    <button
                      className="w-full flex items-center justify-between text-left"
                      onClick={() => setExpandedDay(isExpanded ? null : day.dateKey)}
                    >
                      <div>
                        <p className="text-xs font-medium text-text-primary">{formatDisplayDate(day.dateKey)}</p>
                        <div className="flex gap-2 mt-0.5 text-[11px]">
                          {day.hasFoodData && (
                            <span className="text-text-secondary">{roundDisplay(day.calories)} kcal</span>
                          )}
                          {day.hasWaterData && (
                            <span className="text-accent-secondary">{day.waterMl} ml water</span>
                          )}
                          {!day.hasFoodData && !day.hasWaterData && (
                            <span className="text-text-secondary">No data</span>
                          )}
                        </div>
                      </div>
                      <ChevronDown size={14} className={`text-text-secondary transition-transform ${isExpanded ? 'rotate-180' : ''}`} />
                    </button>
                    {isExpanded && (day.hasFoodData || day.hasWaterData) && (
                      <div className="mt-2 pt-2 border-t border-border grid grid-cols-3 gap-2 text-center">
                        <MiniStat label="Protein" value={`${roundDisplay(day.protein)} g`} />
                        <MiniStat label="Carbs" value={`${roundDisplay(day.carbs)} g`} />
                        <MiniStat label="Fat" value={`${roundDisplay(day.fat)} g`} />
                        <MiniStat label="Fibre" value={day.nutrients.fibre.count > 0 ? `${roundDisplay(day.nutrients.fibre.total)} g` : '–'} />
                        <MiniStat label="Sugar" value={day.nutrients.sugar.count > 0 ? `${roundDisplay(day.nutrients.sugar.total)} g` : '–'} />
                        <MiniStat label="Calcium" value={day.nutrients.calcium.count > 0 ? `${roundDisplay(day.nutrients.calcium.total)} mg` : '–'} />
                        <MiniStat label="Water" value={`${day.waterMl} ml`} accent />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </Modal>
  );
}

function AvgItem({ label, value, accent }: { label: string; value: string; accent?: boolean }) {
  return (
    <div className="text-center">
      <p className="text-[10px] text-text-secondary">{label}</p>
      <p className={`text-sm font-semibold ${accent ? 'text-accent-secondary' : 'text-text-primary'}`}>{value}</p>
    </div>
  );
}

function MiniStat({ label, value, accent }: { label: string; value: string; accent?: boolean }) {
  return (
    <div>
      <p className="text-[10px] text-text-secondary">{label}</p>
      <p className={`text-xs font-medium ${accent ? 'text-accent-secondary' : 'text-text-primary'}`}>{value}</p>
    </div>
  );
}
