import { useState, useEffect, useCallback } from 'react';
import type { UserProfile } from '../types';
import { getProfile, updateProfile as updateProfileRepo } from '../repositories/profile';

export function useProfile() {
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    const p = await getProfile();
    setProfile(p ?? null);
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  const updateProfile = useCallback(async (updates: Partial<UserProfile>) => {
    await updateProfileRepo(updates);
    await load();
  }, [load]);

  return { profile, loading, updateProfile, reload: load };
}
