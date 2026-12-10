import { useState } from 'react';
import { Plus, Search, Pencil, Archive, ArchiveRestore, Utensils } from 'lucide-react';
import { useFoodItems } from '../hooks/useFoodItems';
import FoodFormModal from '../components/FoodFormModal';
import ConfirmDialog from '../components/ConfirmDialog';
import FoodImportButton from '../components/FoodImportButton';
import Toast from '../components/Toast';
import EmptyState from '../components/EmptyState';
import { MAX_FOOD_ITEMS } from '../repositories/foodItems';
import type { FoodItem } from '../types';
import { getNutrientBasis, getUnitLabel, roundDisplay } from '../utils/calculations';

export default function FoodLibrary() {
  const { items, allItems, count, addFoodItem, updateFoodItem, deactivateFoodItem, reactivateFoodItem, search, reload } = useFoodItems();
  const [showForm, setShowForm] = useState(false);
  const [editItem, setEditItem] = useState<FoodItem | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [showInactive, setShowInactive] = useState(false);
  const [deactivateConfirm, setDeactivateConfirm] = useState<FoodItem | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [sortBy, setSortBy] = useState<'name' | 'recent'>('name');

  const handleSearch = (q: string) => {
    setSearchQuery(q);
    search(q);
  };

  const handleSave = async (data: Omit<FoodItem, 'id' | 'createdAt' | 'updatedAt'>) => {
    if (editItem?.id) {
      await updateFoodItem(editItem.id, data);
      setToast('Food item updated');
    } else {
      await addFoodItem(data);
      setToast('Food item added');
    }
    setEditItem(null);
  };

  const handleDeactivate = async () => {
    if (deactivateConfirm?.id) {
      await deactivateFoodItem(deactivateConfirm.id);
      setToast('Food item deactivated');
    }
  };

  const handleReactivate = async (item: FoodItem) => {
    if (item.id) {
      await reactivateFoodItem(item.id);
      setToast('Food item reactivated');
    }
  };

  const activeItems = showInactive
    ? allItems.filter(i => !i.isActive)
    : items;

  const sorted = [...activeItems].sort((a, b) => {
    if (a.isWater && !b.isWater) return -1;
    if (!a.isWater && b.isWater) return 1;
    if (sortBy === 'recent') return b.updatedAt.localeCompare(a.updatedAt);
    return a.name.localeCompare(b.name);
  });

  const canAdd = count < MAX_FOOD_ITEMS;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-bold text-text-primary">Food Library</h1>
          <p className="text-sm text-text-secondary">{count} / {MAX_FOOD_ITEMS} items</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <FoodImportButton allItems={allItems} count={count} addFoodItem={addFoodItem} updateFoodItem={updateFoodItem} onComplete={reload} />
          <button
            className="btn btn-primary btn-sm"
            onClick={() => { setEditItem(null); setShowForm(true); }}
            disabled={!canAdd}
          >
            <Plus size={14} /> Add Food
          </button>
        </div>
      </div>

      {!canAdd && (
        <div className="card card-amber card-warning">
          <p className="text-sm text-warning-yellow">Library limit reached ({MAX_FOOD_ITEMS} items). Deactivate unused items to add new ones.</p>
        </div>
      )}

      <div className="flex gap-2">
        <div className="relative flex-1">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-text-secondary" />
          <input
            className="input pl-9"
            placeholder="Search foods..."
            value={searchQuery}
            onChange={e => handleSearch(e.target.value)}
          />
        </div>
        <select className="select text-sm" value={sortBy} onChange={e => setSortBy(e.target.value as 'name' | 'recent')}>
          <option value="name">Name</option>
          <option value="recent">Recent</option>
        </select>
      </div>

      <div className="flex gap-2">
        <button className={`btn btn-sm ${!showInactive ? 'btn-primary' : 'btn-secondary'}`} onClick={() => { setShowInactive(false); reload(); }}>Active</button>
        <button className={`btn btn-sm ${showInactive ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setShowInactive(true)}>Inactive</button>
      </div>

      {sorted.length === 0 ? (
        <EmptyState
          icon={<Utensils size={40} />}
          title={showInactive ? 'No inactive items' : 'No food items'}
          description={showInactive ? 'All your food items are active.' : 'Start building your food library by adding items.'}
          action={!showInactive ? (
            <button className="btn btn-primary btn-sm" onClick={() => { setEditItem(null); setShowForm(true); }}>
              <Plus size={14} /> Add Food
            </button>
          ) : undefined}
        />
      ) : (
        <div className="space-y-2">
          {sorted.map((item, index) => (
            <div key={item.id} className={`card ${['card-violet', 'card-teal', 'card-blue', 'card-amber', 'card-rose', 'card-lime'][index % 6]} flex items-center justify-between gap-3`}>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2">
                  <p className="text-sm font-medium text-text-primary truncate">{item.name}</p>
                  {item.isWater && <span className="text-xs bg-accent-secondary/15 text-accent-secondary px-1.5 py-0.5 rounded-md">Water</span>}
                </div>
                <p className="text-xs text-text-secondary mt-0.5">
                  {item.calories !== null ? `${roundDisplay(item.calories)} kcal` : 'Calories unknown'}
                  {item.calcium != null && ` · ${roundDisplay(item.calcium)} mg calcium`}
                  {' · '}{item.parentFoodId != null ? 'per serving' : getNutrientBasis(item.measurementType)}
                  {' · '}{getUnitLabel(item.measurementType)}
                </p>
              </div>
              <div className="flex gap-1 shrink-0">
                {!item.isWater && (
                  <>
                    {item.parentFoodId == null && <button className="btn-ghost p-1.5 rounded-lg" onClick={() => { setEditItem(item); setShowForm(true); }} aria-label="Edit"><Pencil size={14} /></button>}
                    {item.isActive ? (
                      <button className="btn-ghost p-1.5 rounded-lg text-warning-orange" onClick={() => setDeactivateConfirm(item)} aria-label="Deactivate"><Archive size={14} /></button>
                    ) : (
                      <button className="btn-ghost p-1.5 rounded-lg text-success" onClick={() => handleReactivate(item)} aria-label="Reactivate"><ArchiveRestore size={14} /></button>
                    )}
                  </>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      <FoodFormModal
        open={showForm}
        onClose={() => { setShowForm(false); setEditItem(null); }}
        onSave={handleSave}
        editItem={editItem}
      />

      <ConfirmDialog
        open={deactivateConfirm !== null}
        onClose={() => setDeactivateConfirm(null)}
        onConfirm={handleDeactivate}
        title="Deactivate Food Item"
        message={`"${deactivateConfirm?.name}" will be hidden from your library but historical logs will be preserved. You can reactivate it later.`}
        confirmLabel="Deactivate"
      />

      {toast && <Toast message={toast} onClose={() => setToast(null)} />}
    </div>
  );
}
