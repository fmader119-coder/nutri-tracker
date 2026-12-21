import { and, asc, desc, eq, isNull, lte } from 'drizzle-orm';

import type { DateKey } from '@/domain/dates';
import type { AppDb } from '@/db/types';
import { bodyWeights } from '@/db/schema';

/** Letztes bekanntes Gewicht am oder vor `date` (für g/kg-Ziele). */
export const latestWeightQuery = (db: AppDb, date: DateKey) =>
  db
    .select()
    .from(bodyWeights)
    .where(and(lte(bodyWeights.date, date), isNull(bodyWeights.deletedAt)))
    .orderBy(desc(bodyWeights.date))
    .limit(1);

/** Alle Gewichtswerte, älteste zuerst. */
export const weightsQuery = (db: AppDb) =>
  db.select().from(bodyWeights).where(isNull(bodyWeights.deletedAt)).orderBy(asc(bodyWeights.date));

export function deleteWeight(db: AppDb, date: DateKey, now: number = Date.now()): void {
  db.update(bodyWeights).set({ deletedAt: now, updatedAt: now, dirty: true }).where(eq(bodyWeights.date, date)).run();
}

/** Viele Werte auf einmal (Import); vorhandene Tage werden ersetzt. */
export function setWeights(db: AppDb, list: readonly { date: DateKey; weightKg: number }[]): void {
  db.transaction((tx) => list.forEach((w) => setWeight(tx, w.date, w.weightKg)));
}

export function latestWeight(db: AppDb, date: DateKey): number | undefined {
  return latestWeightQuery(db, date).get()?.weightKg;
}

export function setWeight(db: AppDb, date: DateKey, weightKg: number, now: number = Date.now()): void {
  if (!(weightKg > 20 && weightKg < 400)) throw new Error('Bitte ein realistisches Gewicht in kg angeben.');
  db.insert(bodyWeights)
    .values({ date, weightKg, createdAt: now, updatedAt: now })
    .onConflictDoUpdate({
      target: bodyWeights.date,
      set: { weightKg, updatedAt: now, deletedAt: null, dirty: true },
    })
    .run();
}
