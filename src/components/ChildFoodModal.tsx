import { useEffect, useMemo, useState } from 'react';
import { calculateAllNutrients, roundDisplay } from '../utils/calculations';
import type { FoodItem } from '../types';
import Modal from './Modal';

interface ChildFoodModalProps {
  parent: FoodItem | null;
  onClose: () => void;
  onSave: (child: Omit<FoodItem, 'id' | 'createdAt' | 'updatedAt'>) => Promise<void>;
}

export default function ChildFoodModal({ parent, onClose, onSave }: ChildFoodModalProps) {
  const defaultSuffix = parent?.measurementType === 'grams' ? ' 100 g' : parent?.measurementType === 'millilitres' ? ' 100 ml' : ' 1 piece';
  const [suffix, setSuffix] = useState(defaultSuffix);
  const [multiplier, setMultiplier] = useState('1');
  const [saving, setSaving] = useState(false);
  const numericMultiplier = Number(multiplier);
  const values = useMemo(() => parent && numericMultiplier > 0 ? calculateAllNutrients(parent, numericMultiplier) : null, [parent, numericMultiplier]);

  useEffect(() => {
    setSuffix(defaultSuffix.trim());
    setMultiplier('1');
  }, [parent?.id]);

  const save = async () => {
    if (!parent?.id || !values || !suffix.trim()) return;
    setSaving(true);
    try {
      await onSave({
        foodType: parent.foodType ?? (parent.measurementType === 'millilitres' ? 'liquid' : 'solid'),
        measurementType: parent.measurementType,
        isWater: false,
        name: `${parent.name} ${suffix.trim()}`,
        parentFoodId: parent.id,
        childMultiplier: numericMultiplier,
        childNameSuffix: ` ${suffix.trim()}`,
        isTemp: false,
        isDeleted: false,
        deletedOn: null,
        calories: values.calories === null ? null : Math.round((values.calories + Number.EPSILON) * 10) / 10,
        protein: values.protein === null ? null : Math.round((values.protein + Number.EPSILON) * 10) / 10,
        carbohydrates: values.carbohydrates === null ? null : Math.round((values.carbohydrates + Number.EPSILON) * 10) / 10,
        fat: values.fat === null ? null : Math.round((values.fat + Number.EPSILON) * 10) / 10,
        fibre: values.fibre === null ? null : Math.round((values.fibre + Number.EPSILON) * 10) / 10,
        sugar: values.sugar === null ? null : Math.round((values.sugar + Number.EPSILON) * 10) / 10,
        addedSugars: values.addedSugars === null ? null : Math.round((values.addedSugars + Number.EPSILON) * 10) / 10,
        saturatedFat: values.saturatedFat === null ? null : Math.round((values.saturatedFat + Number.EPSILON) * 10) / 10,
        transFat: values.transFat === null ? null : Math.round((values.transFat + Number.EPSILON) * 10) / 10,
        cholesterol: values.cholesterol === null ? null : Math.round((values.cholesterol + Number.EPSILON) * 10) / 10,
        sodium: values.sodium === null ? null : Math.round((values.sodium + Number.EPSILON) * 10) / 10,
        calcium: values.calcium === null ? null : Math.round((values.calcium + Number.EPSILON) * 10) / 10,
        defaultServingWeightGrams: parent.defaultServingWeightGrams,
        isActive: true,
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open={parent !== null} onClose={onClose} title={`Add a child food${parent ? ` to ${parent.name}` : ''}`}>
      {parent && (
        <div className="space-y-4">
          <div>
            <label className="block text-sm text-text-secondary mb-1">Name after “{parent.name}”</label>
            <input className="input" value={suffix} onChange={e => {
              const next = e.target.value;
              setSuffix(next);
              const match = next.match(/^\s*(\d+(?:\.\d+)?)/);
              if (match) {
                const amount = Number(match[1]);
                const base = parent.measurementType === 'grams' || parent.measurementType === 'millilitres' ? 100 : 1;
                if (amount > 0) setMultiplier(String(amount / base));
              }
            }} placeholder="e.g. 200 g" />
            <p className="text-xs text-text-secondary mt-1">Child name: {parent.name} {suffix.trim()}</p>
          </div>
          <div>
            <label className="block text-sm text-text-secondary mb-1">Nutrition multiplier</label>
            <input className="input" type="number" min="0.1" step="any" value={multiplier} onChange={e => setMultiplier(e.target.value)} />
          </div>
          {values && (
            <div className="card-elevated card-teal grid grid-cols-2 gap-1 text-sm">
              <span>Calories</span><span className="text-right">{values.calories === null ? 'N/A' : `${roundDisplay(values.calories)} kcal`}</span>
              <span>Protein</span><span className="text-right">{values.protein === null ? 'N/A' : `${roundDisplay(values.protein)} g`}</span>
              <span>Carbs</span><span className="text-right">{values.carbohydrates === null ? 'N/A' : `${roundDisplay(values.carbohydrates)} g`}</span>
              <span>Fat</span><span className="text-right">{values.fat === null ? 'N/A' : `${roundDisplay(values.fat)} g`}</span>
              <span>Calcium</span><span className="text-right">{values.calcium === null ? 'N/A' : `${roundDisplay(values.calcium)} mg`}</span>
            </div>
          )}
          <div className="flex justify-end gap-3">
            <button className="btn btn-secondary" onClick={onClose}>Cancel</button>
            <button className="btn btn-primary" onClick={save} disabled={saving || !(numericMultiplier > 0) || !suffix.trim()}>{saving ? 'Saving…' : 'Save child food'}</button>
          </div>
        </div>
      )}
    </Modal>
  );
}
