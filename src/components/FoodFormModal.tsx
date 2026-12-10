import { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import Modal from './Modal';
import type { FoodItem, MeasurementType } from '../types';
import { validateFoodName, validateNutrientValue, parseOptionalNumber } from '../utils/validation';
import { getNutrientBasis, NUTRIENT_KEYS } from '../utils/calculations';

interface FoodFormModalProps {
  open: boolean;
  onClose: () => void;
  onSave: (data: Omit<FoodItem, 'id' | 'createdAt' | 'updatedAt'>) => Promise<void>;
  editItem?: FoodItem | null;
}

interface FormState {
  name: string;
  foodType: 'solid' | 'liquid';
  measurementType: MeasurementType;
  calories: string;
  protein: string;
  carbohydrates: string;
  fat: string;
  fibre: string;
  sugar: string;
  addedSugars: string;
  saturatedFat: string;
  transFat: string;
  cholesterol: string;
  sodium: string;
  calcium: string;
}

const emptyForm: FormState = {
  name: '', foodType: 'solid', measurementType: 'quantity', calories: '', protein: '',
  carbohydrates: '', fat: '', fibre: '', sugar: '', addedSugars: '', saturatedFat: '', transFat: '', cholesterol: '', sodium: '', calcium: '',
};

export default function FoodFormModal({ open, onClose, onSave, editItem }: FoodFormModalProps) {
  const [form, setForm] = useState<FormState>(emptyForm);
  const [errors, setErrors] = useState<Record<string, string | null>>({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (editItem) {
      setForm({
        name: editItem.name,
        foodType: editItem.foodType ?? (editItem.measurementType === 'millilitres' ? 'liquid' : 'solid'),
        measurementType: editItem.measurementType,
        calories: editItem.calories !== null ? String(editItem.calories) : '',
        protein: editItem.protein !== null ? String(editItem.protein) : '',
        carbohydrates: editItem.carbohydrates !== null ? String(editItem.carbohydrates) : '',
        fat: editItem.fat !== null ? String(editItem.fat) : '',
        fibre: editItem.fibre !== null ? String(editItem.fibre) : '',
        sugar: editItem.sugar !== null ? String(editItem.sugar) : '',
        addedSugars: editItem.addedSugars != null ? String(editItem.addedSugars) : '',
        saturatedFat: editItem.saturatedFat !== null ? String(editItem.saturatedFat) : '',
        transFat: editItem.transFat != null ? String(editItem.transFat) : '',
        cholesterol: editItem.cholesterol != null ? String(editItem.cholesterol) : '',
        sodium: editItem.sodium != null ? String(editItem.sodium) : '',
        calcium: editItem.calcium != null ? String(editItem.calcium) : '',
      });
    } else {
      setForm(emptyForm);
    }
    setErrors({});
  }, [editItem, open]);

  const set = (key: keyof FormState, value: string) => {
    setForm(prev => ({ ...prev, [key]: value }));
    setErrors(prev => ({ ...prev, [key]: null }));
  };

  const validate = (): boolean => {
    const e: Record<string, string | null> = {};
    e.name = validateFoodName(form.name);
    for (const field of NUTRIENT_KEYS) {
      e[field] = validateNutrientValue(form[field]);
    }
    setErrors(e);
    return !Object.values(e).some(v => v !== null);
  };

  const handleSave = async () => {
    if (!validate()) return;
    setSaving(true);
    try {
      await onSave({
        name: form.name.trim().toLowerCase().replace(/\b\p{L}/gu, letter => letter.toUpperCase()),
        foodType: form.foodType,
        measurementType: form.foodType === 'liquid' ? 'millilitres' : form.measurementType,
        calories: parseOptionalNumber(form.calories),
        protein: parseOptionalNumber(form.protein),
        carbohydrates: parseOptionalNumber(form.carbohydrates),
        fat: parseOptionalNumber(form.fat),
        fibre: parseOptionalNumber(form.fibre),
        sugar: parseOptionalNumber(form.sugar),
        addedSugars: parseOptionalNumber(form.addedSugars),
        saturatedFat: parseOptionalNumber(form.saturatedFat),
        transFat: parseOptionalNumber(form.transFat),
        cholesterol: parseOptionalNumber(form.cholesterol),
        sodium: parseOptionalNumber(form.sodium),
        calcium: parseOptionalNumber(form.calcium),
        defaultServingWeightGrams: null,
        isWater: false,
        isActive: true,
      });
      onClose();
    } catch (err) {
      setErrors({ name: (err as Error).message });
    } finally {
      setSaving(false);
    }
  };

  const nutrientFields = [
    { key: 'calories' as const, label: 'Calories (kcal)' },
    { key: 'protein' as const, label: 'Protein (g)' },
    { key: 'carbohydrates' as const, label: 'Carbohydrates (g)' },
    { key: 'fat' as const, label: 'Fat (g)' },
    { key: 'fibre' as const, label: 'Fibre (g)' },
    { key: 'sugar' as const, label: 'Sugar (g)' },
    { key: 'addedSugars' as const, label: 'Added Sugars (g)' },
    { key: 'saturatedFat' as const, label: 'Saturated Fat (g)' },
    { key: 'transFat' as const, label: 'Trans Fat (g)' },
    { key: 'cholesterol' as const, label: 'Cholesterol (mg)' },
    { key: 'sodium' as const, label: 'Sodium (mg)' },
    { key: 'calcium' as const, label: 'Calcium (mg)' },
  ];

  const basis = getNutrientBasis(form.measurementType);

  if (!open) return null;

  return createPortal(
    <Modal
      open={open}
      onClose={onClose}
      title={editItem ? 'Edit Food Item' : 'Add Food Item'}
      overlayClassName="safe-area-modal-overlay"
      contentClassName="food-form-modal"
    >
      <div className="food-form-fields space-y-4">
        <div>
          <label className="block text-sm text-text-secondary mb-1">Name *</label>
          <input className="input" value={form.name} onChange={e => set('name', e.target.value)} placeholder="e.g. Roti" />
          {errors.name && <p className="text-danger text-xs mt-1">{errors.name}</p>}
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-sm text-text-secondary mb-1">Food Type</label>
            <select className="select w-full" value={form.foodType} onChange={e => {
              const foodType = e.target.value as 'solid' | 'liquid';
              setForm(prev => ({ ...prev, foodType, measurementType: foodType === 'liquid' ? 'millilitres' : prev.measurementType === 'millilitres' ? 'quantity' : prev.measurementType }));
            }}>
              <option value="solid">Solid</option>
              <option value="liquid">Liquid</option>
            </select>
          </div>
          <div>
            <label className="block text-sm text-text-secondary mb-1">Serving Basis</label>
            <select className="select w-full" value={form.foodType === 'liquid' ? 'millilitres' : form.measurementType} onChange={e => set('measurementType', e.target.value as MeasurementType)} disabled={form.foodType === 'liquid'}>
              <option value="quantity">Per piece</option>
              <option value="grams">Per 100 g</option>
              <option value="millilitres">Per 100 ml</option>
            </select>
          </div>
        </div>

        <div className="text-xs text-accent-primary font-medium py-1">
          Nutritional values {basis}
        </div>

        <div className="grid grid-cols-2 gap-3">
          {nutrientFields.map(f => (
            <div key={f.key}>
              <label className="block text-xs text-text-secondary mb-1">{f.label}</label>
              <input
                className="input"
                type="number"
                step="any"
                min="0"
                value={form[f.key]}
                onChange={e => set(f.key, e.target.value)}
                placeholder="optional"
              />
              {errors[f.key] && <p className="text-danger text-xs mt-1">{errors[f.key]}</p>}
            </div>
          ))}
        </div>
      </div>
      <div className="flex flex-wrap shrink-0 gap-3 justify-end mt-3 border-t border-border pt-3">
        <button className="btn btn-secondary" onClick={onClose}>Cancel</button>
        <button className="btn btn-primary" onClick={handleSave} disabled={saving}>
          {saving ? 'Saving...' : editItem ? 'Save Changes' : 'Add Food'}
        </button>
      </div>
    </Modal>,
    document.body,
  );
}
