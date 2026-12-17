import { and, asc, eq, isNull, sql } from 'drizzle-orm';

import type { DateKey } from '@/domain/dates';
import { nutrientsForPortion, quickAddNutrients, type Meal, type Portion } from '@/domain/diary';
import { uuidv7 } from '@/domain/ids';
import type { AppDb } from '@/db/types';
import { diaryEntries, foods, type FoodRow } from '@/db/schema';

import { ensureDaySnapshot } from './day-plans';

export const entriesForDateQuery = (db: AppDb, date: DateKey) =>
  db
    .select()
    .from(diaryEntries)
    .where(and(eq(diaryEntries.date, date), isNull(diaryEntries.deletedAt)))
    .orderBy(asc(diaryEntries.loggedAt));

export interface QuickAddInput {
  date: DateKey;
  meal: Meal;
  name?: string;
  energyKcal?: number;
  protein?: number;
  carbs?: number;
  fat?: number;
}

export function addQuickEntry(db: AppDb, input: QuickAddInput, now: number = Date.now()): string {
  const nutrients = quickAddNutrients(input);
  if (!(nutrients.energyKcal! > 0)) throw new Error('Bitte Kalorien oder Makros angeben.');
  const id = uuidv7(now);
  db.transaction((tx) => {
    ensureDaySnapshot(tx, input.date, now);
    tx.insert(diaryEntries)
      .values({
        id,
        date: input.date,
        meal: input.meal,
        name: input.name?.trim() || 'Schnelleintrag',
        nutrients,
        loggedAt: now,
        createdAt: now,
        updatedAt: now,
      })
      .run();
  });
  return id;
}

export function addFoodEntry(
  db: AppDb,
  input: { date: DateKey; meal: Meal; food: FoodRow; portion: Portion },
  now: number = Date.now(),
): string {
  const { food, portion } = input;
  const nutrients = nutrientsForPortion(food, portion);
  const serving = portion.unit === 'serving' ? food.servings.find((s) => s.id === portion.servingId) : undefined;
  const amount = portion.unit === 'base' ? portion.amount : (serving?.amount ?? 0) * portion.count;
  const id = uuidv7(now);
  db.transaction((tx) => {
    ensureDaySnapshot(tx, input.date, now);
    tx.insert(diaryEntries)
      .values({
        id,
        date: input.date,
        meal: input.meal,
        foodId: food.id,
        name: food.name,
        brand: food.brand,
        amount,
        baseUnit: food.baseUnit,
        servingLabel: serving?.label ?? null,
        servingCount: portion.unit === 'serving' ? portion.count : null,
        nutrients,
        loggedAt: now,
        createdAt: now,
        updatedAt: now,
      })
      .run();
    tx.update(foods)
      .set({ lastUsedAt: now, useCount: sql`${foods.useCount} + 1` })
      .where(eq(foods.id, food.id))
      .run();
  });
  return id;
}

export function deleteEntry(db: AppDb, id: string, now: number = Date.now()): void {
  db.update(diaryEntries).set({ deletedAt: now, updatedAt: now, dirty: true }).where(eq(diaryEntries.id, id)).run();
}
