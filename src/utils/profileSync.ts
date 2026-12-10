import type { UserProfile } from '../types';

export function mergeSyncedProfile(local: UserProfile | null, remote: UserProfile | null): UserProfile | null {
  if (!local || !remote) return local ?? remote;
  const profile = remote.updatedAt > local.updatedAt ? remote : local;
  const latestDone = (local.tabletLastDone ?? '') > (remote.tabletLastDone ?? '')
    ? local.tabletLastDone : remote.tabletLastDone;
  return latestDone && latestDone !== profile.tabletLastDone ? { ...profile, tabletLastDone: latestDone } : profile;
}
