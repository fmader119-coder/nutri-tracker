import { and, desc, eq, isNull, like } from 'drizzle-orm';

import { normalizeBarcode } from '@/domain/barcode';
import { uuidv7 } from '@/domain/ids';
import type { MappedFood } from '@/domain/openfoodfacts';
import type { AppDb } from '@/db/types';
import { foods, type FoodRow } from '@/db/schema';

/** „Müller Joghurt Erdbeere“ → „muller joghurt erdbeere“ (Diakritika/Umlaute vereinheitlicht) */
export function toSearchText(...parts: (string | null | undefined)[]): string {
  return parts
    .filter(Boolean)
    .join(' ')
    .toLowerCase()
    .replace(/ß/g, 'ss')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function findFoodByBarcode(db: AppDb, raw: string): FoodRow | undefined {
  const normalized = normalizeBarcode(raw);
  if (!normalized.ok) return undefined;
  return db
    .select()
    .from(foods)
    .where(and(eq(foods.barcode, normalized.code), isNull(foods.deletedAt)))
    .get();
}

/** Speichert/aktualisiert ein Produkt aus Open Food Facts im lokalen Cache. */
export function upsertOffFood(db: AppDb, food: MappedFood, now: number = Date.now()): FoodRow {
  const values = {
    barcode: food.barcode,
    name: food.name,
    brand: food.brand,
    baseUnit: food.baseUnit,
    per100: food.per100,
    servings: food.servings,
    imageUrl: food.imageUrl,
    nutriScore: food.nutriScore,
    searchText: toSearchText(food.name, food.brand),
    sourceUpdatedAt: food.sourceUpdatedAt,
    updatedAt: now,
    // Fremddaten werden nicht hochgeladen
    dirty: false,
  };
  db.insert(foods)
    .values({ id: uuidv7(now), source: 'off', sourceId: food.sourceId, createdAt: now, ...values })
    .onConflictDoUpdate({ target: [foods.source, foods.sourceId], set: values })
    .run();
  return db
    .select()
    .from(foods)
    .where(and(eq(foods.source, 'off'), eq(foods.sourceId, food.sourceId)))
    .get()!;
}

/** Einfache lokale Suche (Präfix je Wort). Wird in Schritt 2 durch FTS5 ersetzt. */
export function searchLocalFoods(db: AppDb, query: string, limit = 30): FoodRow[] {
  const words = toSearchText(query).split(' ').filter(Boolean).slice(0, 5);
  if (!words.length) return [];
  return db
    .select()
    .from(foods)
    .where(and(isNull(foods.deletedAt), ...words.map((w) => like(foods.searchText, `%${w}%`))))
    .orderBy(desc(foods.useCount), desc(foods.lastUsedAt))
    .limit(limit)
    .all();
}
