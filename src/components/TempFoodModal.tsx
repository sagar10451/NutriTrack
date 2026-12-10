import { useEffect, useState } from 'react';
import Modal from './Modal';

export interface TempFoodData {
  description: string;
  servingQuantity: number;
  unit: 'pcs' | 'g' | 'ml';
  multiplier: number;
  calories: number;
  carbohydrates: number;
  protein: number;
  fat: number;
  transFat: number;
  saturatedFat: number;
  fibre: number;
  sugar: number;
  cholesterol: number;
  sodium: number;
  calcium?: number | null;
}

const blank = { calories: '', carbohydrates: '', protein: '', fat: '', transFat: '', saturatedFat: '', fibre: '', sugar: '', cholesterol: '', sodium: '', calcium: '' };
const fields = [
  ['calories', 'Calories (kcal)'], ['protein', 'Protein (g)'], ['carbohydrates', 'Carbohydrates (g)'], ['fat', 'Total fat (g)'],
  ['saturatedFat', 'Saturated fat (g)'], ['transFat', 'Trans fat (g)'], ['cholesterol', 'Cholesterol (mg)'], ['fibre', 'Fibre (g)'],
  ['sugar', 'Sugar (g)'], ['sodium', 'Sodium (mg)'], ['calcium', 'Calcium (mg)'],
] as const;

export default function TempFoodModal({ open, onClose, onLog, initialData }: {
  open: boolean; onClose: () => void; onLog: (data: TempFoodData) => Promise<void>; initialData?: TempFoodData | null;
}) {
  const [description, setDescription] = useState('');
  const [servingQuantity, setServingQuantity] = useState('1');
  const [unit, setUnit] = useState<'pcs' | 'g' | 'ml'>('pcs');
  const [multiplier, setMultiplier] = useState('1');
  const [nutrients, setNutrients] = useState<Record<string, string>>(blank);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (initialData) {
      setDescription(initialData.description); setServingQuantity(String(initialData.servingQuantity)); setUnit(initialData.unit); setMultiplier(String(initialData.multiplier));
      setNutrients(Object.fromEntries(fields.map(([key]) => [key, String(initialData[key] ?? (key === 'calcium' ? '' : 0))])));
    } else {
      setDescription(''); setServingQuantity('1'); setUnit('pcs'); setMultiplier('1'); setNutrients(blank);
    }
    setError('');
  }, [open, initialData]);

  const save = async () => {
    const serving = Number(servingQuantity), times = Number(multiplier);
    if (!description.trim()) { setError('Description is required.'); return; }
    if (!(serving > 0) || !(times > 0)) { setError('Enter a serving size and multiplier greater than zero.'); return; }
    const values = Object.fromEntries(fields.map(([key]) => [key, key === 'calcium' && nutrients[key] === '' ? null : Number(nutrients[key])]));
    if (Object.values(values).some(value => value !== null && (!Number.isFinite(value) || value < 0))) { setError('Nutrition values must be zero or greater.'); return; }
    setSaving(true);
    try {
      await onLog({ description: description.trim(), servingQuantity: serving, unit, multiplier: times, ...values } as TempFoodData);
      onClose();
    } finally { setSaving(false); }
  };

  return <Modal open={open} onClose={onClose} title="Log Temp Food">
    <div className="space-y-3">
      <div><label className="block text-sm text-text-secondary mb-1">Description *</label><input className="input" value={description} onChange={e => setDescription(e.target.value)} placeholder="e.g. Badam milk" autoFocus /></div>
      <div className="grid grid-cols-[1fr_8rem] gap-3">
        <div><label className="block text-sm text-text-secondary mb-1">One serving</label><input className="input" type="number" min="0.1" step="any" value={servingQuantity} onChange={e => setServingQuantity(e.target.value)} /></div>
        <div><label className="block text-sm text-text-secondary mb-1">Unit</label><select className="select w-full" value={unit} onChange={e => setUnit(e.target.value as 'pcs' | 'g' | 'ml')}><option value="ml">ml</option><option value="g">g</option><option value="pcs">item</option></select></div>
      </div>
      <div><label className="block text-sm text-text-secondary mb-1">Multiplier (1 = {servingQuantity || '1'} {unit})</label><input className="input" type="number" min="0.1" step="any" value={multiplier} onChange={e => setMultiplier(e.target.value)} /></div>
      <p className="text-xs text-text-secondary">Enter nutrition for one serving. The multiplier scales every value.</p>
      <div className="grid grid-cols-2 gap-3">{fields.map(([key, label]) => <div key={key}><label className="block text-xs text-text-secondary mb-1">{label}</label><input className="input" type="number" min="0" step="any" value={nutrients[key]} onChange={e => setNutrients(prev => ({ ...prev, [key]: e.target.value }))} /></div>)}</div>
      {error && <p className="text-sm text-danger">{error}</p>}
      <div className="flex justify-end gap-3"><button className="btn btn-secondary" onClick={onClose}>Cancel</button><button className="btn btn-primary" onClick={save} disabled={saving}>{saving ? 'Logging…' : 'Log food'}</button></div>
    </div>
  </Modal>;
}
