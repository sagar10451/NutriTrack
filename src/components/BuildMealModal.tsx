import { useEffect, useMemo, useState } from 'react';
import { Plus, Trash2, Search } from 'lucide-react';
import Modal from './Modal';
import type { FoodItem } from '../types';
import { calculateAllNutrients, roundDisplay } from '../utils/calculations';

type Ingredient = { foodItemId: number; quantity: number };
export default function BuildMealModal({ open, onClose, items, editItem, onSave }: {
  open: boolean; onClose: () => void; items: FoodItem[]; editItem?: FoodItem | null;
  onSave: (data: Omit<FoodItem, 'id' | 'createdAt' | 'updatedAt'>, oldId?: number) => Promise<void>;
}) {
  const [name, setName] = useState(''); const [query, setQuery] = useState(''); const [ingredients, setIngredients] = useState<Ingredient[]>([]); const [amounts, setAmounts] = useState<Record<number, string>>({}); const [error, setError] = useState(''); const [saving, setSaving] = useState(false);
  const parents = useMemo(() => items.filter(item => item.parentFoodId == null && !item.isTemp && !item.isWater && !item.recipeIngredients), [items]);
  useEffect(() => {
    if (!open) return;
    setName(editItem?.name.replace(/^Create your own\((.*)\)$/, '$1') ?? '');
    const initial = editItem?.recipeIngredients ?? [];
    setIngredients(initial); setAmounts(Object.fromEntries(initial.map(ingredient => [ingredient.foodItemId, String(ingredient.quantity)]))); setQuery(''); setError('');
  }, [open, editItem]);
  const filtered = parents.filter(food => food.name.toLowerCase().includes(query.toLowerCase().trim()));
  const add = (food: FoodItem) => {
    if (ingredients.some(item => item.foodItemId === food.id)) return;
    setIngredients(prev => [...prev, { foodItemId: food.id!, quantity: 1 }]); setAmounts(prev => ({ ...prev, [food.id!]: '' }));
  };
  const total = useMemo(() => {
    const sum: Record<string, number | null> = { calories: 0, protein: 0, carbohydrates: 0, fat: 0, saturatedFat: 0, transFat: 0, fibre: 0, sugar: 0, addedSugars: 0, cholesterol: 0, sodium: 0 };
    const keys = { calories: 'calories', protein: 'protein', carbohydrates: 'carbohydrates', fat: 'fat', saturatedFat: 'saturatedFat', transFat: 'transFat', fibre: 'fibre', sugar: 'sugar', addedSugars: 'addedSugars', cholesterol: 'cholesterol', sodium: 'sodium' } as const;
    for (const entry of ingredients) {
      const food = parents.find(item => item.id === entry.foodItemId); if (!food) continue;
      const values = calculateAllNutrients(food, Number(amounts[entry.foodItemId] ?? entry.quantity));
      for (const key of Object.keys(keys) as (keyof typeof keys)[]) sum[key] = sum[key] === null || values[key] === null ? null : (sum[key] ?? 0) + (values[key] ?? 0);
    }
    return sum;
  }, [ingredients, amounts, parents]);
  const save = async () => {
    if (!name.trim()) { setError('Enter a meal description.'); return; }
    if (!ingredients.length) { setError('Add at least one ingredient.'); return; }
    if (ingredients.some(item => !(Number(amounts[item.foodItemId]) > 0))) { setError('Every ingredient needs a quantity greater than zero.'); return; }
    const description = name.trim().toLowerCase().replace(/\b\p{L}/gu, letter => letter.toUpperCase());
    const mealName = `Create your own(${description})`;
    setSaving(true);
    try {
      await onSave({ name: mealName, foodType: 'solid', measurementType: 'quantity', calories: total.calories, protein: total.protein, carbohydrates: total.carbohydrates, fat: total.fat, saturatedFat: total.saturatedFat, transFat: total.transFat, fibre: total.fibre, sugar: total.sugar, addedSugars: total.addedSugars, cholesterol: total.cholesterol, sodium: total.sodium, defaultServingWeightGrams: null, recipeIngredients: ingredients.map(item => ({ ...item, quantity: Number(amounts[item.foodItemId]) })), isTemp: false, isDeleted: false, deletedOn: null, isWater: false, isActive: true }, editItem?.id);
      onClose();
    } catch (err) { setError(err instanceof Error ? err.message : 'Could not save meal.'); }
    finally { setSaving(false); }
  };
  const amountsComplete = ingredients.length > 0 && ingredients.every(item => Number(amounts[item.foodItemId]) > 0);
  return <Modal open={open} onClose={onClose} title={editItem ? 'Edit and log your meal' : 'Create and log a meal'} overlayClassName="meal-builder-overlay" contentClassName="meal-builder-modal-content">
    <div className="space-y-3">
      <div><label className="mb-1 block text-sm text-text-secondary">Description</label><input className="input" value={name} onChange={e => setName(e.target.value)} placeholder="e.g. Jhal Muri" /></div>
      <div>
        <label className="mb-1 block text-sm font-medium text-text-primary">Add ingredients</label>
        <div className="relative"><Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-text-secondary"/><input className="input w-full" style={{ paddingLeft: '2.5rem' }} value={query} onChange={e => setQuery(e.target.value)} placeholder="Search foods, like egg or bread" /></div>
      </div>
      {query && <div className="max-h-32 overflow-y-auto rounded-xl border border-border">{filtered.map(food => { const added = ingredients.some(item => item.foodItemId === food.id); return <button key={food.id} disabled={added} className="flex w-full items-center justify-between px-3 py-2 text-left text-sm hover:bg-bg-elevated disabled:opacity-50" onClick={() => add(food)}><span>{food.name}</span><span className="flex items-center gap-1 text-xs text-accent-primary">{added ? 'Added' : <><Plus size={14}/> Add</>}</span></button>; })}{!filtered.length && <p className="p-3 text-xs text-text-secondary">No parent foods found.</p>}</div>}
      <div className="space-y-2">
        <div><p className="text-sm font-medium text-text-primary">Your ingredients</p><p className="text-xs text-text-secondary">Enter the amount beside each food. Its saved unit is shown automatically.</p></div>
        {ingredients.map(entry => { const food = parents.find(item => item.id === entry.foodItemId); if (!food) return null; const unit = food.measurementType === 'grams' ? 'g' : food.measurementType === 'millilitres' ? 'ml' : 'item'; return <div key={entry.foodItemId} className="grid grid-cols-[minmax(0,1fr)_4.25rem_1.5rem_auto] items-center gap-1 rounded-xl bg-bg-elevated p-2"><span className="min-w-0 truncate text-sm font-medium">{food.name}</span><input aria-label={`${food.name} amount`} className="input w-full px-1 text-center" type="number" min="0.1" step="any" placeholder="Amount" value={amounts[entry.foodItemId] ?? ''} onChange={e => setAmounts(prev => ({ ...prev, [entry.foodItemId]: e.target.value }))}/><span className="text-xs text-text-secondary">{unit}</span><button className="btn-ghost p-1 text-danger" onClick={() => setIngredients(prev => prev.filter(item => item.foodItemId !== entry.foodItemId))} aria-label={`Remove ${food.name}`}><Trash2 size={15}/></button></div>; })}
      </div>
      {ingredients.length > 0 && (amountsComplete ? <div className="rounded-xl border border-accent-secondary/30 bg-accent-secondary/5 p-3"><p className="mb-2 text-sm font-semibold">Combined nutrition (for these amounts)</p><div className="grid grid-cols-2 gap-1 text-xs">{Object.entries(total).map(([key, value]) => <div key={key} className="flex justify-between"><span className="text-text-secondary">{key}</span><span>{value === null ? '—' : roundDisplay(value)}</span></div>)}</div></div> : <p className="rounded-xl bg-bg-elevated px-3 py-2 text-xs text-text-secondary">Add an amount for each ingredient to calculate the meal.</p>)}
      {error && <p className="text-sm text-danger">{error}</p>}
      <div className="meal-builder-actions flex justify-end gap-2"><button className="btn btn-secondary" onClick={onClose}>Cancel</button><button className="btn btn-primary" onClick={() => void save()} disabled={saving || !amountsComplete}>{saving ? 'Saving and logging…' : editItem ? 'Update & Log Meal' : 'Save & Log Meal'}</button></div>
    </div>
  </Modal>;
}
