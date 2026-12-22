import { and, asc, desc, eq, gte, isNotNull, isNull, like } from 'drizzle-orm';

import { normalizeBarcode } from '@/domain/barcode';
import { addDays, type DateKey } from '@/domain/dates';
import {
  defaultPortion,
  portionOf,
  recipeNutrition,
  type FoodItem,
  type Meal,
  type Portion,
  type Recipe,
} from '@/domain/diary';
import { uuidv7 } from '@/domain/ids';
import type { MappedFood } from '@/domain/openfoodfacts';
import type { AppDb } from '@/db/types';
import { diaryEntries, foods, type FoodRow } from '@/db/schema';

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

export type FoodSort = 'frequent' | 'recent' | 'own';
export interface FoodPick {
  food: FoodRow;
  /** zuletzt gegessene Menge (bevorzugt aus derselben Mahlzeit), sonst eine übliche Portion */
  portion: Portion;
}

/**
 * Lebensmittel zum schnellen Eintragen, passend zur Mahlzeit: „Häufig“ zählt zuerst, wie oft etwas in dieser
 * Mahlzeit gegessen wurde (letzte 180 Tage), dann insgesamt. Rezepte stehen in einer eigenen Liste.
 */
export function pickFoods(
  db: AppDb,
  opts: { meal: Meal; sort: FoodSort; recipes?: boolean; today: DateKey; limit?: number },
): FoodPick[] {
  const { meal, sort, recipes = false, today, limit = 40 } = opts;
  const rows = db
    .select()
    .from(foods)
    .where(
      and(
        isNull(foods.deletedAt),
        recipes ? isNotNull(foods.recipe) : isNull(foods.recipe),
        // Eigenes und Rezepte auch dann zeigen, wenn sie noch nie gegessen wurden
        recipes || sort === 'own' ? eq(foods.source, 'user') : isNotNull(foods.lastUsedAt),
      ),
    )
    .all();
  const usage = usageByFood(db, meal, today);
  const none = { inMeal: 0, total: 0 };
  const u = (f: FoodRow) => usage.get(f.id) ?? none;
  const last = (f: FoodRow) => f.lastUsedAt ?? f.createdAt;
  rows.sort((a, b) =>
    sort === 'frequent' ? u(b).inMeal - u(a).inMeal || u(b).total - u(a).total || last(b) - last(a) : last(b) - last(a),
  );
  return rows.slice(0, limit).map((food) => ({ food, portion: lastPortion(food, usage) }));
}

type Usage = Map<
  string,
  { inMeal: number; total: number; last: Pick<FoodItem, 'amount' | 'servingLabel' | 'servingCount'> }
>;

const lastPortion = (food: FoodRow, usage: Usage): Portion => {
  const last = usage.get(food.id)?.last;
  return last ? portionOf(food, last) : defaultPortion(food);
};

export function usageByFood(db: AppDb, meal: Meal, today: DateKey): Usage {
  const entries = db
    .select({
      foodId: diaryEntries.foodId,
      meal: diaryEntries.meal,
      amount: diaryEntries.amount,
      servingLabel: diaryEntries.servingLabel,
      servingCount: diaryEntries.servingCount,
    })
    .from(diaryEntries)
    .where(
      and(isNotNull(diaryEntries.foodId), isNull(diaryEntries.deletedAt), gte(diaryEntries.date, addDays(today, -180))),
    )
    .orderBy(asc(diaryEntries.loggedAt))
    .all();
  const usage: Usage = new Map();
  for (const e of entries) {
    const prev = usage.get(e.foodId!) ?? { inMeal: 0, total: 0, last: e };
    const same = e.meal === meal;
    usage.set(e.foodId!, {
      inMeal: prev.inMeal + (same ? 1 : 0),
      total: prev.total + 1,
      last: same || prev.inMeal === 0 ? e : prev.last,
    });
  }
  return usage;
}

export const pickFor = (food: FoodRow, usage: Usage): FoodPick => ({ food, portion: lastPortion(food, usage) });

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

/** Rezept anlegen (ohne `id`) oder ändern. Frühere Tagebucheinträge behalten ihre Werte. */
export function saveRecipe(
  db: AppDb,
  input: { id?: string; name: string; recipe: Recipe },
  now: number = Date.now(),
): FoodRow {
  const name = input.name.trim();
  if (!name) throw new Error('Bitte einen Namen angeben.');
  if (!input.recipe.items.length) throw new Error('Bitte mindestens eine Zutat hinzufügen.');
  if (!(input.recipe.portions > 0)) throw new Error('Bitte angeben, wie viele Portionen das Rezept ergibt.');
  const id = input.id ?? uuidv7(now);
  const values = {
    name,
    searchText: toSearchText(name),
    recipe: input.recipe,
    ...recipeNutrition(input.recipe),
    updatedAt: now,
    dirty: true,
  };
  if (input.id) {
    db.update(foods)
      .set({ ...values, servings: [...values.servings] })
      .where(eq(foods.id, id))
      .run();
  } else {
    db.insert(foods)
      .values({ id, source: 'user', sourceId: id, createdAt: now, ...values, servings: [...values.servings] })
      .run();
  }
  return getFood(db, id)!;
}

/** Eigenes Lebensmittel oder Rezept entfernen; Tagebucheinträge bleiben. */
export function deleteFood(db: AppDb, id: string, now: number = Date.now()): void {
  db.update(foods).set({ deletedAt: now, updatedAt: now, dirty: true }).where(eq(foods.id, id)).run();
}
