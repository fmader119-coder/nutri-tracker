import { and, asc, desc, eq, isNull } from 'drizzle-orm';

import type { FitSummary } from '@/domain/fit';
import { toDateKey } from '@/domain/dates';
import { uuidv7 } from '@/domain/ids';
import {
  DEFAULT_TEMPLATES,
  personalRates,
  type PlannedSession,
  type Sport,
  type TrainingTemplate,
} from '@/domain/training';
import type { AppDb } from '@/db/types';
import { trainings, trainingTemplates, type TrainingAssessment, type TrainingRow } from '@/db/schema';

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
    .values({
      id,
      date: toDateKey(new Date(fit.startedAt)),
      startedAt: fit.startedAt,
      sport: fit.sport,
      sportRaw: fit.sportRaw,
      source: 'fit',
      durationS: fit.durationS,
      elapsedS: fit.elapsedS,
      distanceM: fit.distanceM,
      ascentM: fit.ascentM,
      kcalTotal: fit.kcalTotal,
      kcalNet: fit.kcalNet,
      avgHr: fit.avgHr,
      maxHr: fit.maxHr,
      zoneMaxHr: fit.zoneMaxHr,
      zones: fit.zones,
      trimp: fit.trimp,
      hrSeries: fit.hrSeries,
      device: fit.device,
      createdAt: now,
      updatedAt: now,
    })
    .run();
  return { id, duplicate: false };
}

export function updateTraining(
  db: AppDb,
  id: string,
  patch: Partial<Pick<TrainingRow, 'sport' | 'title' | 'note'>>,
  now: number = Date.now(),
): void {
  db.update(trainings)
    .set({ ...patch, updatedAt: now, dirty: true })
    .where(eq(trainings.id, id))
    .run();
}

export function setAssessment(db: AppDb, id: string, assessment: TrainingAssessment, now: number = Date.now()): void {
  db.update(trainings).set({ assessment, updatedAt: now, dirty: true }).where(eq(trainings.id, id)).run();
}

export function deleteTraining(db: AppDb, id: string, now: number = Date.now()): void {
  db.update(trainings).set({ deletedAt: now, updatedAt: now, dirty: true }).where(eq(trainings.id, id)).run();
}

/** Eigene kcal/min je Sportart aus allen gespeicherten Trainings. */
export function trainingRates(db: AppDb) {
  return personalRates(
    db
      .select({ sport: trainings.sport, durationS: trainings.durationS, kcalNet: trainings.kcalNet })
      .from(trainings)
      .where(isNull(trainings.deletedAt))
      .all(),
  );
}
