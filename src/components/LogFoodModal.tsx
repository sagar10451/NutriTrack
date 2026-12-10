import { useState, useEffect, useMemo } from 'react';
import Modal from './Modal';
import FoodFormModal from './FoodFormModal';
import type { FoodItem, FoodLogEntry } from '../types';
import { calculateAllNutrients, getUnitLabel, roundDisplay, getTodayKey } from '../utils/calculations';
import { buildLogSnapshot } from '../utils/calculations';
import { validateQuantity } from '../utils/validation';
import { Search, Plus } from 'lucide-react';

interface LogFoodModalProps {
  open: boolean;
  onClose: () => void;
  foodItems: FoodItem[];
  dateKey: string;
  onSave: (entry: Omit<FoodLogEntry, 'id'>) => Promise<void>;
  onCreateFood: (data: Omit<FoodItem, 'id' | 'createdAt' | 'updatedAt'>) => Promise<void>;
  editEntry?: FoodLogEntry | null;
}

export default function LogFoodModal({ open, onClose, foodItems, dateKey, onSave, onCreateFood, editEntry }: LogFoodModalProps) {
  const [selectedFood, setSelectedFood] = useState<FoodItem | null>(null);
  const [quantity, setQuantity] = useState('1');
  const [notes, setNotes] = useState('');
  const [search, setSearch] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [step, setStep] = useState<'select' | 'quantity'>('select');
  const [showCreateFood, setShowCreateFood] = useState(false);

  // Filter out water items from food logging
  const nonWaterItems = useMemo(() => foodItems.filter(f => !f.isWater), [foodItems]);
  const filteredItems = useMemo(() => {
    if (!search.trim()) return nonWaterItems;
    const q = search.toLowerCase();
    return nonWaterItems.filter(f => f.name.toLowerCase().includes(q));
  }, [nonWaterItems, search]);

  useEffect(() => {
    if (editEntry) {
      const food = foodItems.find(f => f.id === editEntry.foodItemId);
      setSelectedFood(food ?? null);
      setQuantity(String(editEntry.quantity));
      setNotes(editEntry.notes ?? '');
      setStep('quantity');
    } else {
      setSelectedFood(null);
      setQuantity('1');
      setNotes('');
      setSearch('');
      setStep('select');
    }
    setError(null);
  }, [editEntry, open, foodItems]);

  const preview = useMemo(() => {
    if (!selectedFood) return null;
    const qty = Number(quantity);
    if (isNaN(qty) || qty <= 0) return null;
    return calculateAllNutrients(selectedFood, qty);
  }, [selectedFood, quantity]);

  const handleSelectFood = (food: FoodItem) => {
    setSelectedFood(food);
    setStep('quantity');
    setQuantity('1');
  };

  const handleSave = async () => {
    if (!selectedFood) return;
    const err = validateQuantity(quantity);
    if (err) { setError(err); return; }
    setSaving(true);
    try {
      const qty = Number(quantity);
      const snapshot = buildLogSnapshot(selectedFood, qty);
      await onSave({
        foodItemId: selectedFood.id!,
        foodNameSnapshot: selectedFood.name,
        measurementType: selectedFood.measurementType,
        quantity: qty,
        unit: getUnitLabel(selectedFood.measurementType),
        ...snapshot,
        dateKey,
        loggedAt: editEntry?.loggedAt ?? new Date().toISOString(),
        notes: notes.trim() || null,
      });
      onClose();
    } catch {
      setError('Failed to save entry');
    } finally {
      setSaving(false);
    }
  };

  const handleCreateFood = async (data: Omit<FoodItem, 'id' | 'createdAt' | 'updatedAt'>) => {
    await onCreateFood(data);
    setShowCreateFood(false);
    // Food list will refresh via parent state — user can now select the new item
  };

  return (
    <>
      <Modal open={open && !showCreateFood} onClose={onClose} title={editEntry ? 'Edit Food Entry' : 'Log Food'}>
        {step === 'select' ? (
          <div className="space-y-3">
            <div className="relative">
              <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-text-secondary" />
              <input
                className="input pl-9"
                placeholder="Search foods..."
                value={search}
                onChange={e => setSearch(e.target.value)}
                autoFocus
              />
            </div>
            <div className="max-h-64 overflow-y-auto space-y-1">
              {filteredItems.length === 0 ? (
                <div className="text-center py-6">
                  <p className="text-text-secondary text-sm mb-3">
                    {nonWaterItems.length === 0
                      ? 'Your food library is empty. Create a food item first to start logging.'
                      : 'No food items match your search.'}
                  </p>
                  <button
                    className="btn btn-primary btn-sm"
                    onClick={() => setShowCreateFood(true)}
                  >
                    <Plus size={14} /> Create New Food
                  </button>
                </div>
              ) : (
                filteredItems.map(food => (
                  <button
                    key={food.id}
                    onClick={() => handleSelectFood(food)}
                    className="w-full text-left px-3 py-2.5 rounded-xl hover:bg-bg-elevated transition-colors flex justify-between items-center"
                  >
                    <span className="text-sm font-medium text-text-primary">{food.name}</span>
                    <span className="text-xs text-text-secondary">
                      {food.calories !== null ? `${food.calories} kcal` : '–'}
                    </span>
                  </button>
                ))
              )}
            </div>
            {filteredItems.length > 0 && (
              <button
                className="btn btn-secondary btn-sm w-full"
                onClick={() => setShowCreateFood(true)}
              >
                <Plus size={14} /> Create New Food
              </button>
            )}
          </div>
        ) : (
          <div className="space-y-4">
            <button className="text-accent-primary text-sm mb-1" onClick={() => setStep('select')}>← Change food</button>
            <div className="card-elevated card-violet">
              <p className="text-base font-semibold text-text-primary">{selectedFood?.name}</p>
              <p className="text-xs text-text-secondary mt-0.5">
                {selectedFood?.calories !== null ? `${selectedFood?.calories} kcal` : 'Calories unknown'}
                {selectedFood?.measurementType === 'grams' ? ' per 100g' : selectedFood?.measurementType === 'millilitres' ? ' per 100ml' : ' per piece'}
              </p>
            </div>

            <div>
              <label className="block text-sm text-text-secondary mb-1">
                Quantity ({getUnitLabel(selectedFood!.measurementType)})
              </label>
              <input
                className="input"
                type="number"
                step="any"
                min="0.1"
                value={quantity}
                onChange={e => { setQuantity(e.target.value); setError(null); }}
                autoFocus
              />
              {error && <p className="text-danger text-xs mt-1">{error}</p>}
            </div>

            {preview && (
              <div className="card-elevated card-teal space-y-1">
                <p className="text-xs text-text-secondary font-medium mb-2">Estimated nutrition</p>
                <div className="grid grid-cols-2 gap-1 text-sm">
                  <span className="text-text-secondary">Calories</span>
                  <span className="text-right font-medium">{preview.calories !== null ? `${roundDisplay(preview.calories)} kcal` : 'N/A'}</span>
                  <span className="text-text-secondary">Protein</span>
                  <span className="text-right">{preview.protein !== null ? `${roundDisplay(preview.protein)} g` : 'N/A'}</span>
                  <span className="text-text-secondary">Carbs</span>
                  <span className="text-right">{preview.carbohydrates !== null ? `${roundDisplay(preview.carbohydrates)} g` : 'N/A'}</span>
                  <span className="text-text-secondary">Fat</span>
                  <span className="text-right">{preview.fat !== null ? `${roundDisplay(preview.fat)} g` : 'N/A'}</span>
                  <span className="text-text-secondary">Calcium</span>
                  <span className="text-right">{preview.calcium !== null ? `${roundDisplay(preview.calcium)} mg` : 'N/A'}</span>
                </div>
              </div>
            )}

            <div>
              <label className="block text-sm text-text-secondary mb-1">Notes (optional)</label>
              <input className="input" value={notes} onChange={e => setNotes(e.target.value)} placeholder="e.g. Breakfast" />
            </div>

            <div className="flex gap-3 justify-end pt-2">
              <button className="btn btn-secondary" onClick={onClose}>Cancel</button>
              <button className="btn btn-primary" onClick={handleSave} disabled={saving}>
                {saving ? 'Saving...' : editEntry ? 'Update' : 'Log Food'}
              </button>
            </div>
          </div>
        )}
      </Modal>

      <FoodFormModal
        open={showCreateFood}
        onClose={() => setShowCreateFood(false)}
        onSave={handleCreateFood}
      />
    </>
  );
}

// Also provide a quick way to log from the dashboard via the dateKey
export function createFoodLogFromModal(dateKey: string): string {
  return dateKey || getTodayKey();
}
