import { and, between, isNull } from 'drizzle-orm';

import type { DateKey } from '@/domain/dates';
import type { StatNutrient } from '@/domain/stats';
import type { AppDb } from '@/db/types';
import { nutritionHistory } from '@/db/schema';

export const historyBetween = (db: AppDb, from: DateKey, to: DateKey) =>
  db
    .select()
    .from(nutritionHistory)
    .where(and(between(nutritionHistory.date, from, to), isNull(nutritionHistory.deletedAt)))
    .all();

export const historyQuery = (db: AppDb) =>
  db.select().from(nutritionHistory).where(isNull(nutritionHistory.deletedAt)).orderBy(nutritionHistory.date);

/** Einen Nährwert für viele Tage übernehmen; die anderen Nährwerte dieser Tage bleiben erhalten. */
export function importHistory(
  db: AppDb,
  nutrient: StatNutrient,
  days: readonly { date: DateKey; value: number }[],
  now: number = Date.now(),
): void {
  db.transaction((tx) => {
    for (const { date, value } of days) {
      tx.insert(nutritionHistory)
        .values({ date, [nutrient]: value, createdAt: now, updatedAt: now })
        .onConflictDoUpdate({
          target: nutritionHistory.date,
          set: { [nutrient]: value, updatedAt: now, deletedAt: null, dirty: true },
        })
        .run();
    }
  });
}

/** Alles Importierte wieder entfernen; eigene Tagebucheinträge bleiben. */
export function clearHistory(db: AppDb, now: number = Date.now()): void {
  db.update(nutritionHistory)
    .set({ energy: null, protein: null, carbs: null, fat: null, deletedAt: now, updatedAt: now, dirty: true })
    .run();
}
