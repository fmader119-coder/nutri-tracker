/**
 * Gespeicherte und frühere Mahlzeiten sowie der Entwurf, an dem im Editor (app/collection.tsx) gearbeitet wird.
 * Der Entwurf liegt in `sync_state`: So überlebt er, wenn iOS die Web-App zwischendurch neu lädt.
 */
import { and, desc, eq, gte, isNull, lt, sql } from 'drizzle-orm';

import type { AppDb } from '@/db/types';
import { diaryEntries, mealTemplates, type FoodRow } from '@/db/schema';
import { addDays, type DateKey } from '@/domain/dates';
import { groupByDay, type FoodItem, type Meal } from '@/domain/diary';
import { uuidv7 } from '@/domain/ids';

import { addItems, deleteEntry, pickItem } from './diary';
import { getLocal, setLocal } from './local';

// ── Gespeicherte Mahlzeiten ─────────────────────────────────────────────────

export type MealTemplateRow = typeof mealTemplates.$inferSelect;

export const listMealTemplates = (db: AppDb): MealTemplateRow[] =>
  db
    .select()
    .from(mealTemplates)
    .where(isNull(mealTemplates.deletedAt))
    .orderBy(desc(mealTemplates.useCount), desc(mealTemplates.updatedAt))
    .all();

export function saveMealTemplate(
  db: AppDb,
  input: { id?: string; name: string; items: FoodItem[] },
  now: number = Date.now(),
): string {
  const name = input.name.trim();
  if (!name) throw new Error('Bitte einen Namen angeben.');
  if (!input.items.length) throw new Error('Bitte mindestens ein Lebensmittel hinzufügen.');
  const id = input.id ?? uuidv7(now);
  const values = { name, items: input.items, updatedAt: now, dirty: true };
  if (input.id) db.update(mealTemplates).set(values).where(eq(mealTemplates.id, id)).run();
  else
    db.insert(mealTemplates)
      .values({ id, createdAt: now, ...values })
      .run();
  return id;
}

export function deleteMealTemplate(db: AppDb, id: string, now: number = Date.now()): void {
  db.update(mealTemplates).set({ deletedAt: now, updatedAt: now, dirty: true }).where(eq(mealTemplates.id, id)).run();
}

export function countTemplateUse(db: AppDb, id: string, now: number = Date.now()): void {
  db.update(mealTemplates)
    .set({ lastUsedAt: now, useCount: sql`${mealTemplates.useCount} + 1` })
    .where(eq(mealTemplates.id, id))
    .run();
}

/** Dieselbe Mahlzeit an früheren Tagen (letzte 60 Tage), neueste zuerst. */
export function earlierMeals(
  db: AppDb,
  meal: Meal,
  before: DateKey,
  limit = 10,
): { date: DateKey; items: FoodItem[] }[] {
  const rows = db
    .select()
    .from(diaryEntries)
    .where(
      and(
        eq(diaryEntries.meal, meal),
        isNull(diaryEntries.deletedAt),
        lt(diaryEntries.date, before),
        gte(diaryEntries.date, addDays(before, -60)),
      ),
    )
    .orderBy(diaryEntries.loggedAt)
    .all();
  return groupByDay(rows)
    .slice(0, limit)
    .map((d) => ({ date: d.date, items: d.items.map(pickItem) }));
}

// ── Entwurf ─────────────────────────────────────────────────────────────────

export interface DraftItem extends FoodItem {
  /** nur zum Entfernen im Editor */
  key: string;
}
export interface CollectionDraft {
  kind: 'recipe' | 'meal';
  /** gesetzt, wenn etwas Gespeichertes geändert wird */
  id?: string;
  name: string;
  /** Eingabetext, nur bei Rezepten */
  portions: string;
  items: DraftItem[];
}

const withKeys = (items: readonly FoodItem[]): DraftItem[] => items.map((i) => ({ ...pickItem(i), key: uuidv7() }));

export function parseDraft(raw: string | null): CollectionDraft | null {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as CollectionDraft;
  } catch {
    return null;
  }
}
export const getDraft = (db: AppDb) => parseDraft(getLocal(db, 'collectionDraft'));
export const setDraft = (db: AppDb, draft: CollectionDraft | null) =>
  setLocal(db, 'collectionDraft', draft && JSON.stringify(draft));

/** Neues Rezept – oder das angefangene fortsetzen. */
export function startRecipe(db: AppDb): void {
  const draft = getDraft(db);
  if (draft?.kind === 'recipe' && !draft.id) return;
  setDraft(db, { kind: 'recipe', name: '', portions: '2', items: [] });
}
export const editRecipe = (db: AppDb, food: FoodRow) =>
  setDraft(db, {
    kind: 'recipe',
    id: food.id,
    name: food.name,
    portions: String(food.recipe!.portions).replace('.', ','),
    items: withKeys(food.recipe!.items),
  });
/** Neue Mahlzeit, vorbelegt mit dem, was gerade eingetragen ist. */
export const startMealTemplate = (db: AppDb, items: readonly FoodItem[]) =>
  setDraft(db, { kind: 'meal', name: '', portions: '', items: withKeys(items) });
export const editMealTemplate = (db: AppDb, t: MealTemplateRow) =>
  setDraft(db, { kind: 'meal', id: t.id, name: t.name, portions: '', items: withKeys(t.items) });

// ── Ziel beim Hinzufügen: Mahlzeit im Tagebuch oder der Entwurf ─────────────

export interface AddTarget {
  date: DateKey;
  meal: Meal;
  draft: boolean;
}

/** Fügt hinzu und liefert die IDs, mit denen `removeFrom` es rückgängig macht. */
export function addTo(db: AppDb, target: AddTarget, items: readonly FoodItem[]): string[] {
  if (!target.draft) return addItems(db, target, items);
  const draft = getDraft(db);
  if (!draft) throw new Error('Das angefangene Rezept ist nicht mehr da. Bitte neu beginnen.');
  const added = withKeys(items);
  setDraft(db, { ...draft, items: [...draft.items, ...added] });
  return added.map((i) => i.key);
}

export function removeFrom(db: AppDb, target: AddTarget, ids: readonly string[]): void {
  if (!target.draft) return ids.forEach((id) => deleteEntry(db, id));
  const draft = getDraft(db);
  if (draft) setDraft(db, { ...draft, items: draft.items.filter((i) => !ids.includes(i.key)) });
}
