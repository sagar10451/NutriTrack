import { useRef, useState } from 'react';
import { Upload } from 'lucide-react';
import type { FoodItem } from '../types';
import { MAX_FOOD_ITEMS } from '../repositories/foodItems';
import Modal from './Modal';
import Toast from './Toast';

type NewFoodItem = Omit<FoodItem, 'id' | 'createdAt' | 'updatedAt'>;

interface FoodImportButtonProps {
  allItems: FoodItem[];
  count: number;
  addFoodItem: (item: NewFoodItem) => Promise<number>;
  updateFoodItem: (id: number, updates: Partial<FoodItem>) => Promise<void>;
  onComplete?: () => void | Promise<void>;
  className?: string;
}

export default function FoodImportButton({ allItems, count, addFoodItem, updateFoodItem, onComplete, className = '' }: FoodImportButtonProps) {
  const fileInput = useRef<HTMLInputElement>(null);
  const [isImporting, setIsImporting] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [session, setSession] = useState<{
    duplicates: Array<{ incoming: NewFoodItem; existing: FoodItem }>;
    index: number;
    added: number;
    replaced: number;
    keptExisting: number;
    skippedSpecial: number;
  } | null>(null);

  const normalizeName = (name: string) => name.normalize('NFKC').trim().toLocaleLowerCase();
  const isProtectedFood = (item: Partial<FoodItem> & { name?: string }) => {
    const name = item.name?.trim() ?? '';
    return item.isTemp === true || item.isWater === true || item.recipeIngredients !== undefined ||
      /^temp food$/i.test(name) || /^create your own(?:\s*\(.*\))?$/i.test(name);
  };

  const readFoodFile = async (file: File) => {
    setIsImporting(true);
    try {
      const parsed: unknown = JSON.parse(await file.text());
      const records = Array.isArray(parsed)
        ? parsed
        : parsed && typeof parsed === 'object' && Array.isArray((parsed as { foods?: unknown }).foods)
          ? (parsed as { foods: unknown[] }).foods
          : null;
      if (!records) throw new Error('The file must contain a JSON list of foods.');

      const nutrientFields = ['calories', 'protein', 'carbohydrates', 'fat', 'fibre', 'sugar', 'addedSugars', 'saturatedFat', 'transFat', 'cholesterol', 'sodium', 'calcium'] as const;
      const seenNames = new Set<string>();
      const incoming: NewFoodItem[] = [];
      let skippedSpecial = 0;

      for (const [index, record] of records.entries()) {
        if (!record || typeof record !== 'object' || Array.isArray(record)) throw new Error(`Food ${index + 1} must be an object.`);
        const row = record as Record<string, unknown>;
        if (typeof row.name !== 'string' || !row.name.trim()) throw new Error(`Food ${index + 1} needs a name.`);
        const name = row.name.trim();
        const measurementType = row.measurementType;
        if (measurementType !== 'grams' && measurementType !== 'millilitres' && measurementType !== 'quantity') {
          throw new Error(`“${name}” needs measurementType set to grams, millilitres, or quantity.`);
        }
        for (const field of nutrientFields) {
          if ((field === 'addedSugars' || field === 'calcium') && row[field] == null) continue;
          if (typeof row[field] !== 'number' || !Number.isFinite(row[field]) || row[field] < 0) {
            throw new Error(`“${name}” needs a valid, non-negative number for ${field}.`);
          }
        }
        if (row.defaultServingWeightGrams != null && (typeof row.defaultServingWeightGrams !== 'number' || !Number.isFinite(row.defaultServingWeightGrams) || row.defaultServingWeightGrams < 0)) {
          throw new Error(`“${name}” has an invalid defaultServingWeightGrams value.`);
        }

        const item = {
          name,
          foodType: measurementType === 'millilitres' ? 'liquid' as const : 'solid' as const,
          parentFoodId: null,
          measurementType,
          calories: row.calories as number,
          protein: row.protein as number,
          carbohydrates: row.carbohydrates as number,
          fat: row.fat as number,
          fibre: row.fibre as number,
          sugar: row.sugar as number,
          addedSugars: row.addedSugars == null ? null : row.addedSugars as number,
          saturatedFat: row.saturatedFat as number,
          transFat: row.transFat as number,
          cholesterol: row.cholesterol as number,
          sodium: row.sodium as number,
          ...(Object.hasOwn(row, 'calcium') ? { calcium: (row.calcium as number | null) ?? null } : {}),
          defaultServingWeightGrams: (row.defaultServingWeightGrams as number | null | undefined) ?? null,
          isWater: false,
          isActive: true,
          isTemp: false,
          isDeleted: false,
          deletedOn: null,
        } satisfies NewFoodItem;

        if (isProtectedFood(item)) {
          skippedSpecial += 1;
          continue;
        }
        const key = normalizeName(name);
        if (seenNames.has(key)) throw new Error(`The JSON file has “${name}” more than once. Keep one copy and try again.`);
        seenNames.add(key);
        incoming.push(item);
      }

      // Archived foods remain in history, but a re-import should create an active item.
      const existingParents = allItems.filter(item => item.parentFoodId == null && item.isActive === true && item.isDeleted !== true && !isProtectedFood(item));
      const duplicates: Array<{ incoming: NewFoodItem; existing: FoodItem }> = [];
      const newItems: NewFoodItem[] = [];
      for (const item of incoming) {
        const existing = existingParents.find(candidate => normalizeName(candidate.name) === normalizeName(item.name));
        if (existing) duplicates.push({ incoming: item, existing });
        else newItems.push(item);
      }

      if (count + newItems.length > MAX_FOOD_ITEMS) {
        throw new Error(`This file has ${newItems.length} new foods, but only ${Math.max(0, MAX_FOOD_ITEMS - count)} spaces are available. Deactivate some foods and try again.`);
      }

      for (const item of newItems) await addFoodItem(item);
      await onComplete?.();
      if (duplicates.length) {
        setSession({ duplicates, index: 0, added: newItems.length, replaced: 0, keptExisting: 0, skippedSpecial });
      } else {
        setToast(`Imported ${newItems.length} new food${newItems.length === 1 ? '' : 's'}${skippedSpecial ? `; skipped ${skippedSpecial} protected item${skippedSpecial === 1 ? '' : 's'}` : ''}.`);
      }
    } catch (error) {
      setToast(error instanceof Error ? error.message : 'Could not import this JSON file.');
    } finally {
      setIsImporting(false);
      if (fileInput.current) fileInput.current.value = '';
    }
  };

  const resolveDuplicate = async (keepJson: boolean) => {
    if (!session) return;
    const duplicate = session.duplicates[session.index];
    let replaced = session.replaced;
    let keptExisting = session.keptExisting;
    try {
      if (keepJson && duplicate.existing.id != null) {
        await updateFoodItem(duplicate.existing.id, duplicate.incoming);
        replaced += 1;
      } else {
        keptExisting += 1;
      }
      const index = session.index + 1;
      if (index >= session.duplicates.length) {
        setSession(null);
        setToast(`Import finished: ${session.added} new, ${replaced} replaced, ${keptExisting} kept${session.skippedSpecial ? `, ${session.skippedSpecial} protected item${session.skippedSpecial === 1 ? '' : 's'} skipped` : ''}.`);
        await onComplete?.();
      } else {
        setSession({ ...session, index, replaced, keptExisting });
      }
    } catch (error) {
      setToast(error instanceof Error ? error.message : 'Could not update this food item.');
    }
  };

  const cancelRemaining = () => {
    if (session) {
      const remaining = session.duplicates.length - session.index;
      setToast(`Imported ${session.added} new food${session.added === 1 ? '' : 's'}; ${remaining} remaining duplicate${remaining === 1 ? '' : 's'} kept as they are in the app.`);
    }
    setSession(null);
  };

  return <>
    <button className={`btn btn-secondary btn-sm ${className}`} onClick={() => fileInput.current?.click()} disabled={isImporting}>
      <Upload size={14} /> {isImporting ? 'Importing…' : 'Import JSON'}
    </button>
    <input
      ref={fileInput}
      type="file"
      accept=".json,application/json"
      className="hidden"
      onChange={event => { const file = event.target.files?.[0]; if (file) void readFoodFile(file); }}
    />
    <Modal open={session !== null} onClose={cancelRemaining} title="Duplicate food">
      {session && (() => {
        const current = session.duplicates[session.index];
        return <>
          <p className="text-sm text-text-secondary mb-5">“{current.incoming.name}” is already in your food list. Which version should the app keep?</p>
          <div className="flex flex-col gap-2">
            <button className="btn btn-secondary w-full" onClick={() => void resolveDuplicate(false)}>Keep existing app item</button>
            <button className="btn btn-primary w-full" onClick={() => void resolveDuplicate(true)}>Keep JSON item</button>
          </div>
          <p className="text-xs text-text-secondary mt-3 text-center">Duplicate {session.index + 1} of {session.duplicates.length}. Closing leaves remaining duplicates unchanged.</p>
        </>;
      })()}
    </Modal>
    {toast && <Toast message={toast} onClose={() => setToast(null)} />}
  </>;
}
