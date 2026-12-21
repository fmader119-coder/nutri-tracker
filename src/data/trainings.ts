import { and, asc, desc, eq, isNotNull, isNull } from 'drizzle-orm';

import type { FitSummary } from '@/domain/fit';
import { toDateKey } from '@/domain/dates';
import { uuidv7 } from '@/domain/ids';
import {
  DEFAULT_TEMPLATES,
  personalRates,
  type PlannedSession,
  type Sport,
  type TrainingTemplate,
  watchNet,
} from '@/domain/training';
import type { AppDb } from '@/db/types';
import { latestWeight } from './weights';
import { trainings, trainingTemplates, type TrainingRow } from '@/db/schema';

// ── Vorlagen ────────────────────────────────────────────────────────────────

export const templatesQuery = (db: AppDb) =>
  db
    .select()
    .from(trainingTemplates)
    .where(isNull(trainingTemplates.deletedAt))
    .orderBy(asc(trainingTemplates.sortOrder), asc(trainingTemplates.createdAt));

export const rowToTemplate = (r: typeof trainingTemplates.$inferSelect): TrainingTemplate => ({
  id: r.id,
  name: r.name,
  emoji: r.emoji,
  sortOrder: r.sortOrder,
  sessions: r.sessions,
});

export function listTemplates(db: AppDb): TrainingTemplate[] {
  return templatesQuery(db).all().map(rowToTemplate);
}

export function createTemplate(
  db: AppDb,
  input: { name: string; emoji: string; sessions: PlannedSession[] },
  now: number = Date.now(),
): string {
  const name = input.name.trim();
  if (!name) throw new Error('Bitte einen Namen angeben.');
  if (input.sessions.length === 0) throw new Error('Mindestens eine Einheit angeben.');
  const id = uuidv7(now);
  const sortOrder = listTemplates(db).length;
  db.insert(trainingTemplates)
    .values({ id, name, emoji: input.emoji, sortOrder, sessions: input.sessions, createdAt: now, updatedAt: now })
    .run();
  return id;
}

export function deleteTemplate(db: AppDb, id: string, now: number = Date.now()): void {
  db.update(trainingTemplates)
    .set({ deletedAt: now, updatedAt: now, dirty: true })
    .where(eq(trainingTemplates.id, id))
    .run();
}

/** Legt die vorgefertigten Trainingstage an, falls noch keine Vorlage existiert (auch nach Updates). */
export function seedTemplates(db: AppDb, now: number = Date.now()): void {
  const any = db.select({ id: trainingTemplates.id }).from(trainingTemplates).limit(1).get();
  if (any) return;
  db.transaction((tx) => {
    DEFAULT_TEMPLATES.forEach((t, i) => createTemplate(tx, t, now + i));
  });
}

// ── Aufgezeichnete Trainings ────────────────────────────────────────────────

export const trainingsQuery = (db: AppDb, sport?: Sport) =>
  db
    .select()
    .from(trainings)
    .where(sport ? and(isNull(trainings.deletedAt), eq(trainings.sport, sport)) : isNull(trainings.deletedAt))
    .orderBy(desc(trainings.startedAt));

export const trainingsForDateQuery = (db: AppDb, date: string) =>
  db
    .select()
    .from(trainings)
    .where(and(isNull(trainings.deletedAt), eq(trainings.date, date)))
    .orderBy(asc(trainings.startedAt));

export const trainingQuery = (db: AppDb, id: string) => db.select().from(trainings).where(eq(trainings.id, id));

export function getTraining(db: AppDb, id: string): TrainingRow | undefined {
  const row = trainingQuery(db, id).get();
  return row && !row.deletedAt ? row : undefined;
}

/** Speichert ein ausgewertetes FIT-Training. Doppelte Uploads (gleiche Startzeit + Sportart) werden erkannt. */
export function addFitTraining(
  db: AppDb,
  fit: FitSummary,
  now: number = Date.now(),
): { id: string; duplicate: boolean } {
  const existing = db
    .select({ id: trainings.id })
    .from(trainings)
    .where(and(eq(trainings.startedAt, fit.startedAt), isNull(trainings.deletedAt)))
    .get();
  if (existing) return { id: existing.id, duplicate: true };
  const id = uuidv7(now);
  db.insert(trainings)
    .values({ id, date: toDateKey(new Date(fit.startedAt)), ...fitValues(fit), createdAt: now, updatedAt: now })
    .run();
  return { id, duplicate: false };
}

/** Messwerte einer FIT-Datei als Spalten. */
export const fitValues = (fit: FitSummary) => ({ ...fit, source: 'fit' as const, kcalSource: 'watch' as const });

export function updateTraining(
  db: AppDb,
  id: string,
  patch: Partial<Pick<TrainingRow, 'sport' | 'title' | 'note'>>,
  now: number = Date.now(),
): void {
  const row = getTraining(db, id);
  // Andere Sportart: der Uhrwert wird je Sportart unterschiedlich angerechnet
  const kcal =
    patch.sport && row?.kcalTotal != null
      ? { kcalNet: watchNet(row.kcalTotal, row.durationS, latestWeight(db, row.date), patch.sport) }
      : {};
  db.update(trainings)
    .set({ ...patch, ...kcal, updatedAt: now, dirty: true })
    .where(eq(trainings.id, id))
    .run();
}

/** Nur für training-log.ts; die Oberfläche nutzt `removeTraining`, damit das Tagesziel stimmt. */
export function deleteTraining(db: AppDb, id: string, now: number = Date.now()): void {
  db.update(trainings).set({ deletedAt: now, updatedAt: now, dirty: true }).where(eq(trainings.id, id)).run();
}

/** Alle geloggten Trainings (mit RPE). */
export const loggedQuery = (db: AppDb) =>
  db
    .select()
    .from(trainings)
    .where(and(isNull(trainings.deletedAt), isNotNull(trainings.rpe)))
    .orderBy(asc(trainings.startedAt));

/** Netto-kcal der geloggten Trainings eines Tages; null, wenn nichts geloggt ist. */
export const sumLogged = (rows: readonly Pick<TrainingRow, 'rpe' | 'kcalNet'>[]): number | null => {
  const logged = rows.filter((t) => t.rpe != null);
  return logged.length ? logged.reduce((sum, t) => sum + (t.kcalNet ?? 0), 0) : null;
};

export const loggedKcal = (db: AppDb, date: string): number | null => sumLogged(trainingsForDateQuery(db, date).all());

/** Eigene kcal/min je Sportart – nur aus gemessenen Trainings, nicht aus eigenen Schätzungen. */
export function trainingRates(db: AppDb) {
  return personalRates(
    db
      .select({ sport: trainings.sport, durationS: trainings.durationS, kcalNet: trainings.kcalNet })
      .from(trainings)
      .where(and(isNull(trainings.deletedAt), eq(trainings.source, 'fit')))
      .all(),
  );
}
