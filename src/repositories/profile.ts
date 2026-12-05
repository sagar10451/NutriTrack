import { db, scheduleCloudSync } from '../db';
import type { UserProfile } from '../types';

export async function getProfile(): Promise<UserProfile | undefined> {
  return db.userProfile.toCollection().first();
}

export async function updateProfile(updates: Partial<UserProfile>): Promise<void> {
  const profile = await getProfile();
  if (profile?.id) {
    await db.userProfile.update(profile.id, { ...updates, updatedAt: new Date().toISOString() });
    scheduleCloudSync();
  }
}
