import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { db } from '../db';
import Analytics from '../pages/Analytics';
import { addDays, getTodayKey } from '../utils/calculations';

vi.mock('recharts', async importOriginal => ({
  ...await importOriginal<typeof import('recharts')>(),
  ResponsiveContainer: () => null,
}));

describe('Analytics', () => {
  beforeEach(async () => {
    await Promise.all([db.foodLogs.clear(), db.waterLogs.clear(), db.weightEntries.clear()]);
  });

  it('counts food logs below the old cutoff, including zero-calorie entries', async () => {
    const today = getTodayKey();
    const entry = {
      foodItemId: 1,
      foodNameSnapshot: 'Food',
      measurementType: 'quantity' as const,
      quantity: 1,
      unit: 'serving',
      proteinSnapshot: null,
      carbohydrateSnapshot: null,
      fatSnapshot: null,
      fibreSnapshot: null,
      sugarSnapshot: null,
      saturatedFatSnapshot: null,
      loggedAt: new Date().toISOString(),
      notes: null,
    };
    await db.foodLogs.bulkAdd([
      { ...entry, dateKey: today, calorieSnapshot: 400 },
      { ...entry, dateKey: addDays(today, -1), calorieSnapshot: 0 },
    ]);

    render(<Analytics />);

    expect((await screen.findByText('Days logged')).parentElement).toHaveTextContent('Days logged2');
    expect(screen.getByText('Avg kcal/day').parentElement).toHaveTextContent('Avg kcal/day200');
  });

  it('includes water and S / D / M entries on days without food logs', async () => {
    const dateKey = getTodayKey();
    const loggedAt = new Date().toISOString();
    await db.waterLogs.bulkAdd([
      { dateKey, loggedAt, amountMl: 500, notes: null },
      { dateKey, loggedAt, amountMl: 0, notes: 'SDM:S' },
    ]);

    render(<Analytics />);
    fireEvent.click(await screen.findByRole('button', { name: 'Water' }));
    expect(screen.getByText('Avg ml/day').parentElement).toHaveTextContent('Avg ml/day500');

    fireEvent.click(screen.getByRole('button', { name: 'S / D / M' }));
    expect(screen.getByText('S · last 7 days').parentElement).toHaveTextContent('S · last 7 days1');
  });

  it('shows weight records when weight is the only data in the selected range', async () => {
    await db.weightEntries.add({ dateKey: getTodayKey(), loggedAt: new Date().toISOString(), weightKg: 70 });

    render(<Analytics />);
    fireEvent.click(await screen.findByRole('button', { name: 'Weight' }));

    expect(screen.queryByText('No analytics data')).toBeNull();
    expect(screen.queryByText('No weight records')).toBeNull();
  });
});
