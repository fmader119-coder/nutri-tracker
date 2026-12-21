/**
 * Training loggen: Erst mit Dauer und RPE zählt eine Einheit zum kcal-Ziel des Tages.
 * Mit FIT-Datei kommen Dauer und kcal von der Uhr; die KI kann den Wert danach genauer bestimmen.
 */
import { and, eq, inArray, isNull } from 'drizzle-orm';

import type { DateKey } from '@/domain/dates';
import { formatDayLabel } from '@/domain/dates';
import type { FitSummary } from '@/domain/fit';
import { uuidv7 } from '@/domain/ids';
import { boundKcal, DEFAULT_BODY_WEIGHT_KG, estimateLogged, watchNet, type Sport } from '@/domain/training';
import type { AppDb } from '@/db/types';
import { trainings, type TrainingAssessment, type TrainingRow } from '@/db/schema';

import { getLocal, setLocal } from './local';
import { rebaseDay } from './day-plans';
import { deleteTraining, fitValues, getTraining, loggedKcal, trainingRates } from './trainings';
import { latestWeight } from './weights';

export interface LogInput {
  /** vorhandenes Training bearbeiten bzw. nachträglich loggen */
  id?: string;
  date: DateKey;
  sport: Sport;
  /** wird bei FIT-Trainings von der Datei bestimmt */
  minutes: number;
  rpe: number;
  note?: string | null;
  planIndex?: number | null;
  /** neu angehängte Datei */
  fit?: FitSummary | null;
}

export function logTraining(db: AppDb, input: LogInput, now: number = Date.now()): string {
  if (!(input.rpe >= 1 && input.rpe <= 10)) throw new Error('Bitte RPE von 1 bis 10 wählen.');
  const { fit, date } = input;
  if (!fit && !(input.minutes > 0)) throw new Error('Bitte die Dauer angeben.');

  // Datei schon bekannt? Aus dem Verlauf übernehmen statt doppelt speichern.
  const known = fit
    ? db
        .select()
        .from(trainings)
        .where(and(eq(trainings.startedAt, fit.startedAt), eq(trainings.source, 'fit'), isNull(trainings.deletedAt)))
        .all()
        .find((t) => t.id !== input.id)
    : undefined;
  if (known?.rpe != null) throw new Error(`Diese Datei ist schon geloggt (${formatDayLabel(known.date)}).`);

  const current = input.id ? getTraining(db, input.id) : undefined;
  const id = current?.id ?? known?.id ?? uuidv7(now);
  const measured = fit ?? (current?.source === 'fit' ? current : null);
  const weightKg = latestWeight(db, date);
  const minutes = measured ? measured.durationS / 60 : input.minutes;
  const watch =
    measured?.kcalTotal != null ? watchNet(measured.kcalTotal, measured.durationS, weightKg, input.sport) : null;

  const values = {
    ...(fit ? fitValues(fit) : {}),
    date,
    sport: input.sport,
    rpe: Math.round(input.rpe),
    note: input.note?.trim() || null,
    planIndex: input.planIndex ?? null,
    durationS: Math.round(minutes * 60),
    kcalNet: watch ?? estimateLogged({ ...input, minutes }, weightKg, trainingRates(db)).kcal,
    kcalSource: watch != null ? ('watch' as const) : ('rpe' as const),
    updatedAt: now,
    dirty: true,
  };

  db.transaction((tx) => {
    const first = loggedKcal(tx, date) == null;
    if (current && known) deleteTraining(tx, known.id, now);
    if (current || known) tx.update(trainings).set(values).where(eq(trainings.id, id)).run();
    else {
      tx.insert(trainings)
        .values({ startedAt: startOf(date, now), source: 'manual', ...values, id, createdAt: now })
        .run();
    }
    if (first) rebaseDay(tx, date, now);
    if (current && current.date !== date && loggedKcal(tx, current.date) == null) rebaseDay(tx, current.date, now);
  });
  return id;
}

/** Ohne Uhr: heute jetzt, an anderen Tagen mittags. */
const startOf = (date: DateKey, now: number) => {
  const noon = new Date(`${date}T12:00:00`).getTime();
  return Math.abs(now - noon) < 12 * 3600_000 ? now : noon;
};

export function removeTraining(db: AppDb, id: string, now: number = Date.now()): void {
  const row = getTraining(db, id);
  if (!row) return;
  db.transaction((tx) => {
    deleteTraining(tx, id, now);
    if (row.rpe != null && loggedKcal(tx, row.date) == null) rebaseDay(tx, row.date, now);
  });
}

/** Referenzwerte (netto) für die KI-Auswertung. */
export function kcalReferences(db: AppDb, row: TrainingRow) {
  const weightKg = latestWeight(db, row.date);
  return {
    weightKg: weightKg ?? DEFAULT_BODY_WEIGHT_KG,
    watchKcal: row.kcalTotal != null ? watchNet(row.kcalTotal, row.durationS, weightKg, row.sport) : null,
    rpeKcal:
      row.rpe != null
        ? // bewusst ohne eigene Raten: die stammen selbst aus Uhrwerten
          estimateLogged({ sport: row.sport, minutes: row.durationS / 60, rpe: row.rpe }, weightKg).kcal
        : null,
  };
}

/** KI-Auswertung speichern; ihr kcal-Wert gilt nur in einem plausiblen Rahmen um die Referenzen. */
export function applyAssessment(
  db: AppDb,
  row: TrainingRow,
  assessment: TrainingAssessment,
  now: number = Date.now(),
): void {
  const { watchKcal, rpeKcal } = kcalReferences(db, row);
  const kcal =
    assessment.kcalNet != null && assessment.kcalNet > 0
      ? {
          kcalNet: boundKcal(assessment.kcalNet, [watchKcal ?? 0, rpeKcal ?? 0]),
          kcalSource: 'ai' as const,
        }
      : {};
  db.update(trainings)
    .set({ assessment, ...kcal, updatedAt: now, dirty: true })
    .where(eq(trainings.id, row.id))
    .run();
}

/**
 * Einmalig nach dem Update: Kletter- und Boulder-kcal wurden früher zu hoch angesetzt.
 * Gespeicherte Einheiten werden mit den neuen Annahmen nachgerechnet, KI-Werte auf den neuen Rahmen begrenzt.
 */
export function recalcClimbing(db: AppDb, now: number = Date.now()): void {
  if (getLocal(db, 'climbingKcal') === '2') return;
  db.transaction((tx) => {
    const rows = tx
      .select()
      .from(trainings)
      .where(and(inArray(trainings.sport, ['climbing', 'bouldering']), isNull(trainings.deletedAt)))
      .all();
    const store = (id: string, kcalNet: number) =>
      tx.update(trainings).set({ kcalNet, updatedAt: now, dirty: true }).where(eq(trainings.id, id)).run();
    // Erst Gemessenes: daraus entstehen die eigenen kcal/min für die reinen Schätzungen
    const estimated = rows.filter((row) => {
      const { watchKcal, rpeKcal } = kcalReferences(tx, row);
      if (row.kcalSource === 'ai' && row.kcalNet != null) {
        store(row.id, boundKcal(row.kcalNet, [watchKcal ?? 0, rpeKcal ?? 0]));
      } else if (watchKcal != null) store(row.id, watchKcal);
      else return row.rpe != null;
      return false;
    });
    const rates = trainingRates(tx);
    for (const row of estimated) {
      const input = { sport: row.sport, minutes: row.durationS / 60, rpe: row.rpe! };
      store(row.id, estimateLogged(input, latestWeight(tx, row.date), rates).kcal);
    }
    setLocal(tx, 'climbingKcal', '2');
  });
}
