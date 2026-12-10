import { afterEach, describe, expect, it, vi } from 'vitest';
import { db } from '../db';
import { getProfile, updateProfile } from '../repositories/profile';
import { clearRemoteSyncSession, initializeRemoteSync } from '../services/remoteSync';

const { fetchSnapshot, saveSnapshot } = vi.hoisted(() => ({
  fetchSnapshot: vi.fn(),
  saveSnapshot: vi.fn(),
}));

vi.mock('../services/supabase', () => ({
  supabase: {
    from: () => ({
      select: () => ({ eq: () => ({ maybeSingle: fetchSnapshot }) }),
      upsert: saveSnapshot,
    }),
  },
}));

describe('Cloud sync on reopening NutriTrack', () => {
  afterEach(async () => {
    clearRemoteSyncSession();
    localStorage.clear();
    await db.userProfile.clear();
    fetchSnapshot.mockReset();
    saveSnapshot.mockReset();
  });

  it('uploads newer saved changes for the same account instead of replacing them', async () => {
    const today = '2026-12-10';
    const changes = { tabletLastDone: today, importantDates: [{ item: 'Service', lastDone: '', nextOn: today }] };
    await updateProfile(changes);
    const localProfile = (await getProfile())!;
    const remoteProfile = { ...localProfile, updatedAt: '2000-01-01T00:00:00Z', tabletLastDone: null, importantDates: [] };
    fetchSnapshot.mockResolvedValue({ data: { payload: {
      profile: remoteProfile, foodItems: [], foodLogs: [], waterLogs: [], weightEntries: [], exerciseLogs: [],
      dailyNotes: [], reminderSettings: null, tombstones: {},
    } } });
    saveSnapshot.mockResolvedValue({ error: null });
    localStorage.setItem('nutritrack_last_cloud_user_v1', 'same-account');

    await initializeRemoteSync('same-account');

    expect(await getProfile()).toMatchObject(changes);
    expect(saveSnapshot).toHaveBeenCalledWith(expect.objectContaining({
      user_id: 'same-account',
      payload: expect.objectContaining({ profile: expect.objectContaining(changes) }),
    }), { onConflict: 'user_id' });
  });
});
