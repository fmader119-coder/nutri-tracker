import { eq } from 'drizzle-orm';

import type { WeekSchedule } from '@/domain/day-plan';
import { DEFAULT_MEAL_PLAN, type MealPlan } from '@/domain/diary';
import type { AppDb } from '@/db/types';
import { settings } from '@/db/schema';

export const SETTING_KEYS = {
  weekSchedule: 'weekSchedule',
  defaultProfileId: 'defaultProfileId',
  mealPlan: 'mealPlan',
} as const;

export interface SettingsShape {
  weekSchedule: WeekSchedule;
  defaultProfileId: string | null;
  mealPlan: MealPlan;
}

const DEFAULTS: SettingsShape = { weekSchedule: {}, defaultProfileId: null, mealPlan: DEFAULT_MEAL_PLAN };

export function getSetting<K extends keyof SettingsShape>(db: AppDb, key: K): SettingsShape[K] {
  const row = db.select().from(settings).where(eq(settings.key, key)).get();
  if (!row || row.deletedAt) return DEFAULTS[key];
  return row.value as SettingsShape[K];
}

export function setSetting<K extends keyof SettingsShape>(
  db: AppDb,
  key: K,
  value: SettingsShape[K],
  now: number = Date.now(),
): void {
  db.insert(settings)
    .values({ key, value, createdAt: now, updatedAt: now, dirty: true })
    .onConflictDoUpdate({
      target: settings.key,
      set: { value, updatedAt: now, deletedAt: null, dirty: true },
    })
    .run();
}

/** Für `useLiveQuery`: alle Einstellungen. */
export const settingsQuery = (db: AppDb) => db.select().from(settings);

export function parseSettings(
  rows: readonly { key: string; value: unknown; deletedAt: number | null }[],
): SettingsShape {
  const out: SettingsShape = { ...DEFAULTS };
  for (const row of rows) {
    if (row.deletedAt) continue;
    if (row.key === SETTING_KEYS.weekSchedule) out.weekSchedule = row.value as WeekSchedule;
    if (row.key === SETTING_KEYS.mealPlan) out.mealPlan = row.value as MealPlan;
    if (row.key === SETTING_KEYS.defaultProfileId) out.defaultProfileId = row.value as string | null;
  }
  return out;
}
