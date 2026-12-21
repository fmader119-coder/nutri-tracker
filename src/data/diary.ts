import { and, asc, between, eq, isNull, sql } from 'drizzle-orm';

import type { DateKey } from '@/domain/dates';
import { nutrientsForPortion, portionToBaseAmount, quickAddNutrients, type Meal, type Portion } from '@/domain/diary';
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

export const entriesBetweenQuery = (db: AppDb, from: DateKey, to: DateKey) =>
  db
    .select({ date: diaryEntries.date, meal: diaryEntries.meal, nutrients: diaryEntries.nutrients })
    .from(diaryEntries)
    .where(and(between(diaryEntries.date, from, to), isNull(diaryEntries.deletedAt)));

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

function portionValues(food: FoodRow, portion: Portion) {
  const serving = portion.unit === 'serving' ? food.servings.find((s) => s.id === portion.servingId) : undefined;
  return {
    amount: portionToBaseAmount(food, portion),
    servingLabel: serving?.label ?? null,
    servingCount: portion.unit === 'serving' ? portion.count : null,
    nutrients: nutrientsForPortion(food, portion),
  };
}

export function addFoodEntry(
  db: AppDb,
  input: { date: DateKey; meal: Meal; food: FoodRow; portion: Portion },
  now: number = Date.now(),
): string {
  const { food, portion } = input;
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
        baseUnit: food.baseUnit,
        ...portionValues(food, portion),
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

export const entryQuery = (db: AppDb, id: string) =>
  db
    .select()
    .from(diaryEntries)
    .where(and(eq(diaryEntries.id, id), isNull(diaryEntries.deletedAt)));

/** Menge (und Mahlzeit) eines Eintrags ändern. */
export function updateFoodEntry(
  db: AppDb,
  id: string,
  input: { meal: Meal; food: FoodRow; portion: Portion },
  now: number = Date.now(),
): void {
  db.update(diaryEntries)
    .set({ meal: input.meal, ...portionValues(input.food, input.portion), updatedAt: now, dirty: true })
    .where(eq(diaryEntries.id, id))
    .run();
}

export function deleteEntry(db: AppDb, id: string, now: number = Date.now()): void {
  db.update(diaryEntries).set({ deletedAt: now, updatedAt: now, dirty: true }).where(eq(diaryEntries.id, id)).run();
}
