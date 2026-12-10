import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import TabletReminder from '../components/TabletReminder';
import { db } from '../db';
import { getProfile, updateProfile } from '../repositories/profile';
import { getTodayKey } from '../utils/calculations';

describe('Tablet reminder', () => {
  beforeEach(async () => { await db.userProfile.clear(); });
  afterEach(() => vi.useRealTimers());

  it('stays due until done and then returns two calendar days after completion', async () => {
    vi.setSystemTime(new Date(2026, 11, 10, 12));
    const view = render(<TabletReminder today={getTodayKey()} />);
    expect(await screen.findByText('Eat Tablet')).toBeVisible();

    vi.setSystemTime(new Date(2026, 11, 11, 12));
    view.rerender(<TabletReminder today={getTodayKey()} />);
    expect(screen.getByText('Eat Tablet')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Mark tablet done' }));
    await waitFor(() => expect(screen.queryByText('Eat Tablet')).toBeNull());
    expect((await getProfile())?.tabletLastDone).toBe('2026-12-11');

    vi.setSystemTime(new Date(2026, 11, 12, 12));
    view.rerender(<TabletReminder today={getTodayKey()} />);
    expect(screen.queryByText('Eat Tablet')).toBeNull();
    expect(screen.getByRole('button', { name: 'Log tablet early' })).toBeVisible();

    vi.setSystemTime(new Date(2026, 11, 13, 12));
    view.rerender(<TabletReminder today={getTodayKey()} />);
    expect(screen.getByText('Eat Tablet')).toBeVisible();
  });

  it('restarts the schedule from the date of an early completion', async () => {
    await updateProfile({ tabletLastDone: '2026-12-11' });
    vi.setSystemTime(new Date(2026, 11, 12, 12));
    const view = render(<TabletReminder today={getTodayKey()} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Log tablet early' }));
    expect(screen.getByText('Log tablet')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Mark tablet done' }));
    await waitFor(() => expect(screen.queryByText('Log tablet')).toBeNull());
    expect((await getProfile())?.tabletLastDone).toBe('2026-12-12');

    vi.setSystemTime(new Date(2026, 11, 13, 12));
    view.rerender(<TabletReminder today={getTodayKey()} />);
    expect(screen.queryByText('Eat Tablet')).toBeNull();
    vi.setSystemTime(new Date(2026, 11, 14, 12));
    view.rerender(<TabletReminder today={getTodayKey()} />);
    expect(screen.getByText('Eat Tablet')).toBeVisible();
  });
});
