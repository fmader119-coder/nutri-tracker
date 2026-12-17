import { DEFAULT_PROFILES, type WeekSchedule } from '@/domain/day-plan';
import type { AppDb } from '@/db/types';

import { createProfile, listProfiles } from './profiles';
import { setSetting } from './settings';

/**
 * Legt beim ersten Start drei Beispielprofile und einen Wochenplan an
 * (Mo/Mi/Fr = 1× Training, sonst Ruhetag). Idempotent.
 */
export function seedDefaults(db: AppDb, now: number = Date.now()): void {
  if (listProfiles(db).length > 0) return;
  db.transaction((tx) => {
    const [rest, once] = DEFAULT_PROFILES.map((p, i) =>
      createProfile(tx, { name: p.name, emoji: p.emoji, spec: p.spec }, now + i),
    );
    const schedule: WeekSchedule = { 1: once, 2: rest, 3: once, 4: rest, 5: once, 6: rest, 7: rest };
    setSetting(tx, 'weekSchedule', schedule, now);
    setSetting(tx, 'defaultProfileId', rest, now);
  });
}
