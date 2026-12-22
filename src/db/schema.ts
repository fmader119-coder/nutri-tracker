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
import type { BaseUnit, Meal, Serving, FoodItem, Recipe } from '@/domain/diary';
import type { GoalSpec } from '@/domain/goals';
import type { NutrientMap } from '@/domain/nutrients';
import type { PhaseColor, PhasePlan } from '@/domain/phases';
import type { DayTraining, PlannedSession, Sport } from '@/domain/training';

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
    /** Zutaten, wenn es ein eigenes Rezept ist (per100 und servings sind daraus berechnet) */
    recipe: text('recipe', { mode: 'json' }).$type<Recipe>(),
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
  /** Geplante Einheiten des Tages (Vorlage oder von Claude), Summe = energyDeltaKcal */
  training: text('training', { mode: 'json' }).$type<DayTraining>(),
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

/** Gespeicherte Mahlzeiten: mehrere Lebensmittel, die mit einem Tippen eingetragen werden. */
export const mealTemplates = sqliteTable('meal_templates', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  items: text('items', { mode: 'json' }).$type<FoodItem[]>().notNull(),
  lastUsedAt: integer('last_used_at'),
  useCount: integer('use_count').notNull().default(0),
  ...syncColumns,
});

export const bodyWeights = sqliteTable('body_weights', {
  date: text('date').primaryKey(),
  weightKg: real('weight_kg').notNull(),
  ...syncColumns,
});

/**
 * Importierte Tagessummen (Apple Health) nur für die Statistik – keine Mahlzeiten, keine Einträge im Tagebuch.
 * null = für diesen Nährwert nichts importiert.
 */
export const nutritionHistory = sqliteTable('nutrition_history', {
  date: text('date').primaryKey(),
  energy: real('energy'),
  protein: real('protein'),
  carbs: real('carbs'),
  fat: real('fat'),
  ...syncColumns,
});

/** Aufgezeichnete Trainings (FIT-Upload) mit Zusammenfassung und ausgedünnter HF-Kurve. */
export const trainings = sqliteTable(
  'trainings',
  {
    id: text('id').primaryKey(),
    date: text('date').notNull(),
    startedAt: integer('started_at').notNull(),
    sport: text('sport').$type<Sport>().notNull(),
    sportRaw: text('sport_raw'),
    title: text('title'),
    source: text('source', { enum: ['fit', 'manual'] }).notNull(),
    durationS: integer('duration_s').notNull(),
    elapsedS: integer('elapsed_s'),
    distanceM: real('distance_m'),
    ascentM: real('ascent_m'),
    kcalTotal: integer('kcal_total'),
    kcalNet: integer('kcal_net'),
    avgHr: integer('avg_hr'),
    maxHr: integer('max_hr'),
    zoneMaxHr: integer('zone_max_hr'),
    zones: text('zones', { mode: 'json' }).$type<number[]>(),
    trimp: integer('trimp'),
    hrSeries: text('hr_series', { mode: 'json' }).$type<[number, number][]>(),
    device: text('device'),
    note: text('note'),
    /** Anstrengung 1–10. Gesetzt = geloggt: erst dann zählt das Training zum kcal-Ziel. */
    rpe: integer('rpe'),
    /** Position in den geplanten Einheiten des Tages (null = zusätzlich) */
    planIndex: integer('plan_index'),
    /** Herkunft von kcalNet: Uhr, Schätzung aus Dauer + RPE oder KI-Auswertung der Uhrdaten */
    kcalSource: text('kcal_source', { enum: ['watch', 'rpe', 'ai'] }),
    assessment: text('assessment', { mode: 'json' }).$type<TrainingAssessment>(),
    ...syncColumns,
  },
  (t) => [index('trainings_date_idx').on(t.date), index('trainings_sport_idx').on(t.sport, t.startedAt)],
);

export interface TrainingAssessment {
  headline: string;
  summary: string;
  highlights: string[];
  nextTime: string;
  /** Von der KI geschätzter Mehrverbrauch und warum */
  kcalNet?: number;
  kcalReason?: string;
  createdAt: number;
}

/** Vorgefertigte Trainingstage, z. B. „Klettern vormittags + Kraft nachmittags“. */
export const trainingTemplates = sqliteTable('training_templates', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  emoji: text('emoji').notNull().default('🏋️'),
  sortOrder: integer('sort_order').notNull().default(0),
  sessions: text('sessions', { mode: 'json' }).$type<PlannedSession[]>().notNull(),
  ...syncColumns,
});

/** Trainingsphasen: Zeitraum mit wiederkehrendem Wochenplan, bestimmt das tägliche Kalorienziel. */
export const trainingPhases = sqliteTable(
  'training_phases',
  {
    id: text('id').primaryKey(),
    name: text('name').notNull(),
    color: text('color').$type<PhaseColor>().notNull(),
    startDate: text('start_date').notNull(),
    /** letzter Tag (einschließlich) */
    endDate: text('end_date').notNull(),
    plan: text('plan', { mode: 'json' }).$type<PhasePlan>().notNull(),
    ...syncColumns,
  },
  (t) => [index('training_phases_start_idx').on(t.startDate)],
);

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
export type TrainingRow = typeof trainings.$inferSelect;
export type TrainingPhaseRow = typeof trainingPhases.$inferSelect;
export type TrainingTemplateRow = typeof trainingTemplates.$inferSelect;
