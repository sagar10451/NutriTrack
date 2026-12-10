import { useEffect, useMemo, useState } from 'react';
import { Activity } from 'lucide-react';
import { getActiveFoodItems } from '../repositories/foodItems';
import type { FoodItem } from '../types';

const nutrients = [
  ['calories', 'Calories', 'kcal'], ['protein', 'Protein', 'g'], ['carbohydrates', 'Carbohydrates', 'g'],
  ['sugar', 'Total Sugars', 'g'], ['addedSugars', 'Added Sugars', 'g'], ['fat', 'Fat', 'g'],
  ['saturatedFat', 'Saturated Fat', 'g'], ['transFat', 'Trans Fat', 'g'], ['fibre', 'Fibre', 'g'],
  ['cholesterol', 'Cholesterol', 'mg'], ['sodium', 'Sodium', 'mg'], ['calcium', 'Calcium', 'mg'],
] as const;
type Key = typeof nutrients[number][0];

export default function NutrientsPage() {
  const [foods, setFoods] = useState<FoodItem[]>([]);
  const [selected, setSelected] = useState<Key>('protein');
  useEffect(() => { void getActiveFoodItems().then(setFoods); }, []);
  const activeNutrient = nutrients.find(([key]) => key === selected)!;
  const ranked = useMemo(() => foods
    .filter(food => food.parentFoodId == null && !food.isTemp && !food.isWater && food.isDeleted !== true)
    .filter(food => typeof food[selected] === 'number' && Number.isFinite(food[selected]))
    .sort((a, b) => (b[selected] ?? 0) - (a[selected] ?? 0)), [foods, selected]);

  return <div className="space-y-4">
    <div><h1 className="text-xl font-bold text-text-primary">Nutrients</h1><p className="mt-1 text-xs text-text-secondary">Parent foods ranked by the values entered in your food list.</p></div>
    <div className="flex flex-wrap gap-2">{nutrients.map(([key, label]) => <button key={key} className={`btn btn-sm ${selected === key ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setSelected(key)}>{label}</button>)}</div>
    <section className="card card-teal space-y-2">
      <h2 className="text-sm font-semibold text-text-primary">{activeNutrient[1]} · highest first</h2>
      {ranked.length ? ranked.map((food, index) => <div key={food.id} className="flex items-center justify-between gap-3 rounded-xl bg-bg-elevated px-3 py-2.5">
        <div className="min-w-0"><span className="mr-2 text-xs text-text-secondary">{index + 1}.</span><span className="text-sm font-medium text-text-primary">{food.name}</span><span className="ml-2 text-xs text-text-secondary">{food.measurementType === 'grams' ? 'per 100 g' : food.measurementType === 'millilitres' ? 'per 100 ml' : 'per piece'}</span></div>
        <span className="shrink-0 text-sm font-semibold text-accent-secondary">{food[selected]} {activeNutrient[2]}</span>
      </div>) : <div className="py-8 text-center text-sm text-text-secondary"><Activity size={22} className="mx-auto mb-2 opacity-60"/>No parent foods have a saved {activeNutrient[1].toLowerCase()} value.</div>}
    </section>
  </div>;
}
