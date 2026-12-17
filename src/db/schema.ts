/**
 * Lokales SQLite-Schema (Drizzle ORM). Offline-first: Die lokale DB ist die
 * Quelle der Wahrheit, die Cloud ist ein optionaler Spiegel.
 *
 * Synchronisierte Tabellen tragen die Spalten aus `syncColumns`:
 * - `updatedAt`  Zeitpunkt der letzten Änderung (Last-Write-Wins je Zeile)
 * - `deletedAt`  Tombstone statt physischem Löschen (damit Löschungen synchronisiert werden)
 * - `dirty`      1 = lokal geändert, noch nicht hochgeladen
 */
import { index, integer, real, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';

import type { DaySnapshot } from '@/domain/day-plan';
import type { BaseUnit, Meal, Serving } from '@/domain/diary';
import type { GoalSpec } from '@/domain/goals';
import type { NutrientMap } from '@/domain/nutrients';

const syncColumns = {
  createdAt: integer('created_at').notNull(),
  updatedAt: integer('updated_at').notNull(),
  deletedAt: integer('deleted_at'),
  dirty: integer('dirty', { mode: 'boolean' }).notNull().default(true),
};

/**
 * Lebensmittel: Cache aus Open Food Facts / BLS sowie eigene Lebensmittel.
 * Nur `source = 'user'` wird synchronisiert; Fremddaten werden bei Bedarf neu geladen.
 */
export const foods = sqliteTable(
  'foods',
  {
    id: text('id').primaryKey(),
    source: text('source', { enum: ['off', 'bls', 'user'] }).notNull(),
    sourceId: text('source_id'),
    barcode: text('barcode'),
    name: text('name').notNull(),
    brand: text('brand'),
    baseUnit: text('base_unit').$type<BaseUnit>().notNull().default('g'),
    per100: text('per100', { mode: 'json' }).$type<NutrientMap>().notNull(),
    servings: text('servings', { mode: 'json' }).$type<Serving[]>().notNull().default([]),
    imageUrl: text('image_url'),
    nutriScore: text('nutri_score'),
    /** Normalisierter Suchtext (Kleinbuchstaben, ohne Diakritika) */
    searchText: text('search_text').notNull(),
    lastUsedAt: integer('last_used_at'),
    useCount: integer('use_count').notNull().default(0),
    sourceUpdatedAt: integer('source_updated_at'),
    ...syncColumns,
  },
  (t) => [
    uniqueIndex('foods_source_uq').on(t.source, t.sourceId),
    index('foods_barcode_idx').on(t.barcode),
    index('foods_last_used_idx').on(t.lastUsedAt),
  ],
);

/** Tagesprofile („Ruhetag“, „1× Training“, „2× Training“ …) */
export const goalProfiles = sqliteTable('goal_profiles', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  emoji: text('emoji').notNull().default('🎯'),
  sortOrder: integer('sort_order').notNull().default(0),
  spec: text('spec', { mode: 'json' }).$type<GoalSpec>().notNull(),
  archivedAt: integer('archived_at'),
  ...syncColumns,
});

/**
 * Ein Eintrag pro Kalendertag, nur wenn vom Wochenplan abgewichen oder der Tag
 * eingefroren wurde. Primärschlüssel ist das Datum (YYYY-MM-DD).
 */
export const dayPlans = sqliteTable('day_plans', {
  date: text('date').primaryKey(),
  profileId: text('profile_id'),
  snapshot: text('snapshot', { mode: 'json' }).$type<DaySnapshot>(),
  energyDeltaKcal: integer('energy_delta_kcal').notNull().default(0),
  note: text('note'),
  ...syncColumns,
});

/** Tagebucheinträge. Nährwerte werden als Snapshot gespeichert (Historie bleibt stabil). */
export const diaryEntries = sqliteTable(
  'diary_entries',
  {
    id: text('id').primaryKey(),
    date: text('date').notNull(),
    meal: text('meal').$type<Meal>().notNull(),
    foodId: text('food_id'),
    name: text('name').notNull(),
    brand: text('brand'),
    /** Menge in Basiseinheit (g/ml); null bei Quick-Add */
    amount: real('amount'),
    baseUnit: text('base_unit').$type<BaseUnit>(),
    servingLabel: text('serving_label'),
    servingCount: real('serving_count'),
    nutrients: text('nutrients', { mode: 'json' }).$type<NutrientMap>().notNull(),
    loggedAt: integer('logged_at').notNull(),
    ...syncColumns,
  },
  (t) => [index('diary_date_idx').on(t.date, t.meal)],
);

export const bodyWeights = sqliteTable('body_weights', {
  date: text('date').primaryKey(),
  weightKg: real('weight_kg').notNull(),
  ...syncColumns,
});

/** Einstellungen als Key-Value (JSON), z. B. Wochenplan und Standardprofil. */
export const settings = sqliteTable('settings', {
  key: text('key').primaryKey(),
  value: text('value', { mode: 'json' }).$type<unknown>().notNull(),
  ...syncColumns,
});

/** Lokaler Sync-Zustand (wird nicht synchronisiert). */
export const syncState = sqliteTable('sync_state', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
});

export type FoodRow = typeof foods.$inferSelect;
export type GoalProfileRow = typeof goalProfiles.$inferSelect;
export type DayPlanRow = typeof dayPlans.$inferSelect;
export type DiaryEntryRow = typeof diaryEntries.$inferSelect;
export type BodyWeightRow = typeof bodyWeights.$inferSelect;
