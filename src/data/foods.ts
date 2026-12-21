import { and, desc, eq, isNotNull, isNull, like } from 'drizzle-orm';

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
    .orderBy(desc(eq(foods.source, 'user')))
    .get();
}

/** Speichert/aktualisiert ein Lebensmittel aus Open Food Facts oder dem BLS im lokalen Cache. */
export function upsertFood(db: AppDb, food: MappedFood, now: number = Date.now()): FoodRow {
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
    .values({ id: uuidv7(now), source: food.source, sourceId: food.sourceId, createdAt: now, ...values })
    .onConflictDoUpdate({ target: [foods.source, foods.sourceId], set: values })
    .run();
  return db
    .select()
    .from(foods)
    .where(and(eq(foods.source, food.source), eq(foods.sourceId, food.sourceId)))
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

export const foodQuery = (db: AppDb, id: string) => db.select().from(foods).where(eq(foods.id, id));

export function getFood(db: AppDb, id: string): FoodRow | undefined {
  return foodQuery(db, id).get();
}

/** Zuletzt verwendete Lebensmittel (für die Schnellauswahl). */
export const recentFoodsQuery = (db: AppDb, limit = 15) =>
  db
    .select()
    .from(foods)
    .where(and(isNull(foods.deletedAt), isNotNull(foods.lastUsedAt)))
    .orderBy(desc(foods.lastUsedAt))
    .limit(limit);

export interface UserFoodInput {
  name: string;
  brand?: string | null;
  barcode?: string | null;
  baseUnit: 'g' | 'ml';
  per100: MappedFood['per100'];
  servings?: MappedFood['servings'];
}

/**
 * Eigenes Produkt anlegen (z. B. wenn ein Barcode nicht in Open Food Facts steht).
 * Mit Barcode wird es beim nächsten Scan sofort gefunden.
 */
export function createUserFood(db: AppDb, input: UserFoodInput, now: number = Date.now()): FoodRow {
  const name = input.name.trim();
  if (!name) throw new Error('Bitte einen Namen angeben.');
  if (!(input.per100.energyKcal !== undefined && input.per100.energyKcal >= 0)) {
    throw new Error('Bitte die Kalorien pro 100 g/ml angeben.');
  }
  let barcode: string | null = null;
  if (input.barcode?.trim()) {
    const n = normalizeBarcode(input.barcode);
    if (!n.ok) throw new Error('Der Barcode ist ungültig.');
    barcode = n.code;
  }
  const id = uuidv7(now);
  db.insert(foods)
    .values({
      id,
      source: 'user',
      sourceId: id,
      barcode,
      name,
      brand: input.brand?.trim() || null,
      baseUnit: input.baseUnit,
      per100: input.per100,
      servings: input.servings ?? [],
      searchText: toSearchText(name, input.brand),
      createdAt: now,
      updatedAt: now,
    })
    .run();
  return getFood(db, id)!;
}
