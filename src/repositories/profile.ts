import { db, scheduleCloudSync } from '../db';
import type { UserProfile } from '../types';

export async function getProfile(): Promise<UserProfile | undefined> {
  return db.userProfile.toCollection().first();
}

export async function updateProfile(updates: Partial<UserProfile>): Promise<void> {
  const now = new Date().toISOString();
  await db.transaction('rw', db.userProfile, async () => {
    const profile = await getProfile();
    if (profile) {
      await db.userProfile.put({ ...profile, ...updates, id: profile.id ?? 1, updatedAt: now });
      return;
    }

    // Keep profile saves reliable if the default row has not been seeded yet.
    await db.userProfile.put({
      id: 1,
      age: null,
      sex: null,
      heightCm: null,
      currentWeightKg: null,
      targetWeightKg: null,
      dailyCalorieTarget: 1500,
      dailyWaterTargetMl: 2500,
      weightLossGoalKgPerWeek: 0.5,
      calorieTolerance: 100,
      orangeThresholdPercentage: 110,
      createdAt: now,
      updatedAt: now,
      ...updates,
    });
  });
  scheduleCloudSync();
}
