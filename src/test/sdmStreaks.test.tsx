import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { db } from '../db';
import Dashboard from '../pages/Dashboard';
import { addWaterLog, getSdmTrackingLogs, getWaterLogsByDate, getWaterLogsByDateRange } from '../repositories/waterLogs';
import { addDays, getTodayKey } from '../utils/calculations';
import { getSdmStreak, sdmRestartNote } from '../utils/sdmStreaks';
import type { WaterLogEntry } from '../types';

function entry(dateKey: string, notes: string, amountMl = 0): WaterLogEntry {
  return { dateKey, notes, amountMl, loggedAt: `${dateKey}T12:00:00.000Z` };
}

describe('S, D, and M streaks', () => {
  beforeEach(async () => {
    await db.waterLogs.clear();
  });

  it('starts each letter on its own date and counts calendar days', () => {
    const logs = [
      entry('2026-03-07', 'SDM:S'),
      entry('2026-03-08', sdmRestartNote('S')),
      entry('2026-03-09', sdmRestartNote('D')),
      entry('2026-03-11', 'SDM:S'),
    ];
    expect(getSdmStreak(logs, 'S', '2026-03-08')).toMatchObject({ current: 0, best: 0 });
    expect(getSdmStreak(logs, 'S', '2026-03-09')).toMatchObject({ current: 1, best: 1 });
    expect(getSdmStreak(logs, 'D', '2026-03-09')).toMatchObject({ current: 0, best: 0 });
    expect(getSdmStreak(logs, 'M', '2026-03-09').startedOn).toBeNull();
  });

  it('keeps the best streak through duplicate taps and manual resets', () => {
    const logs = [
      entry('2026-04-01', sdmRestartNote('S')),
      entry('2026-04-05', 'SDM:S'),
      entry('2026-04-05', 'SDM:S'),
      entry('2026-04-06', sdmRestartNote('S')),
    ];
    expect(getSdmStreak(logs, 'S', '2026-04-05')).toMatchObject({ current: 0, best: 4 });
    expect(getSdmStreak(logs, 'S', '2026-04-06')).toMatchObject({ current: 0, best: 4 });
    expect(getSdmStreak(logs, 'S', '2026-04-07')).toMatchObject({ current: 1, best: 4 });
  });

  it('updates the displayed streak from saved logs and shows calendar history', async () => {
    const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
    const today = getTodayKey();
    const fourDaysAgo = addDays(today, -4);
    const yesterday = addDays(today, -1);
    await addWaterLog(entry(fourDaysAgo, sdmRestartNote('S')));
    await addWaterLog(entry(yesterday, sdmRestartNote('D')));
    const view = render(<Dashboard />);
    try {
      await screen.findByText('Best 4 days');
      expect(screen.getByText('Best 1 day')).toBeVisible();
      const currentS = screen.getByRole('status', { name: 'S current streak' });
      const dailyCounts = within(screen.getByRole('group', { name: 'Daily S, D, and M counts' }));
      fireEvent.click(dailyCounts.getByRole('button', { name: 'S 0' }));
      fireEvent.click(await dailyCounts.findByRole('button', { name: 'S 1' }));
      await dailyCounts.findByRole('button', { name: 'S 2' });
      await waitFor(() => expect(currentS).toHaveTextContent('0 days'));
      expect(screen.getByText('Best 4 days')).toBeVisible();
      expect(screen.getByText('Best 1 day')).toBeVisible();

      fireEvent.click(screen.getByRole('button', { name: 'View history' }));
      const dialog = screen.getByRole('dialog', { name: 'Streak history' });
      expect(dialog.querySelector(`time[datetime="${today}"]`)).toHaveAttribute('title', 'Entry logged');
      fireEvent.click(within(dialog).getByRole('button', { name: 'D' }));
      expect(dialog.querySelector(`time[datetime="${today}"]`)).toHaveAttribute('title', 'No entry');
      fireEvent.click(within(dialog).getByRole('button', { name: 'Close' }));

      fireEvent.click(screen.getAllByRole('button', { name: 'Delete S entry' })[0]);
      await dailyCounts.findByRole('button', { name: 'S 1' });
      expect(currentS).toHaveTextContent('0 days');
      fireEvent.click(screen.getByRole('button', { name: 'Delete S entry' }));
      await waitFor(() => expect(currentS).toHaveTextContent('4 days'));
      fireEvent.click(screen.getByRole('button', { name: 'Reset S streak' }));
      const resetPrompt = screen.getByRole('dialog', { name: 'Reset S streak?' });
      expect(currentS).toHaveTextContent('4 days');
      fireEvent.click(within(resetPrompt).getByRole('button', { name: 'Cancel' }));
      expect(screen.queryByRole('dialog', { name: 'Reset S streak?' })).toBeNull();
      expect(currentS).toHaveTextContent('4 days');

      fireEvent.click(screen.getByRole('button', { name: 'Reset S streak' }));
      fireEvent.click(within(screen.getByRole('dialog', { name: 'Reset S streak?' })).getByRole('button', { name: 'Reset streak' }));
      await waitFor(() => expect(currentS).toHaveTextContent('0 days'));
      expect(screen.getByText('Best 4 days')).toBeVisible();
      fireEvent.click(screen.getByRole('button', { name: 'Start M streak' }));
      await screen.findByRole('button', { name: 'Reset M streak' });

      expect(await getWaterLogsByDate(today)).toEqual([]);
      expect(await getWaterLogsByDateRange(fourDaysAgo, today)).toEqual([]);
      expect(await getSdmTrackingLogs()).toHaveLength(4);
    } finally {
      view.unmount();
      scrollTo.mockRestore();
    }
  });
});
