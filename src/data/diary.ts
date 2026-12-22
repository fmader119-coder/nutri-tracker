import { and, asc, between, eq, isNull, sql } from 'drizzle-orm';

import type { DateKey } from '@/domain/dates';
import { quickAddNutrients, toItem, type FoodItem, type Meal, type Portion } from '@/domain/diary';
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

/** Schnelleintrag aus kcal und/oder Makros. */
export function quickItem(input: Omit<QuickAddInput, 'date' | 'meal'>): FoodItem {
  const nutrients = quickAddNutrients(input);
  if (!(nutrients.energyKcal! > 0)) throw new Error('Bitte Kalorien oder Makros angeben.');
  return {
    foodId: null,
    name: input.name?.trim() || 'Schnelleintrag',
    brand: null,
    amount: null,
    baseUnit: null,
    servingLabel: null,
    servingCount: null,
    nutrients,
  };
}

/** Nur die Felder eines FoodItem – auch aus einer ganzen Tagebuchzeile. */
export const pickItem = (e: FoodItem): FoodItem => ({
  foodId: e.foodId,
  name: e.name,
  brand: e.brand,
  amount: e.amount,
  baseUnit: e.baseUnit,
  servingLabel: e.servingLabel,
  servingCount: e.servingCount,
  nutrients: e.nutrients,
});

/** Einen oder mehrere Einträge zu einer Mahlzeit hinzufügen; liefert ihre IDs. */
export function addItems(
  db: AppDb,
  target: { date: DateKey; meal: Meal },
  items: readonly FoodItem[],
  now: number = Date.now(),
): string[] {
  return db.transaction((tx) => {
    ensureDaySnapshot(tx, target.date, now);
    return items.map((item, i) => {
      const id = uuidv7(now + i);
      tx.insert(diaryEntries)
        .values({
          id,
          date: target.date,
          meal: target.meal,
          ...pickItem(item),
          loggedAt: now + i,
          createdAt: now,
          updatedAt: now,
        })
        .run();
      if (item.foodId) {
        tx.update(foods)
          .set({ lastUsedAt: now, useCount: sql`${foods.useCount} + 1` })
          .where(eq(foods.id, item.foodId))
          .run();
      }
      return id;
    });
  });
}

export const addQuickEntry = (db: AppDb, input: QuickAddInput, now: number = Date.now()): string =>
  addItems(db, input, [quickItem(input)], now)[0];

export const addFoodEntry = (
  db: AppDb,
  input: { date: DateKey; meal: Meal; food: FoodRow; portion: Portion },
  now: number = Date.now(),
): string => addItems(db, input, [toItem(input.food, input.portion)], now)[0];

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
    .set({ meal: input.meal, ...toItem(input.food, input.portion), updatedAt: now, dirty: true })
    .where(eq(diaryEntries.id, id))
    .run();
}

export function deleteEntry(db: AppDb, id: string, now: number = Date.now()): void {
  db.update(diaryEntries).set({ deletedAt: now, updatedAt: now, dirty: true }).where(eq(diaryEntries.id, id)).run();
}
