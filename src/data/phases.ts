import { and, asc, eq, gte, isNull } from 'drizzle-orm';

import { todayKey, type DateKey } from '@/domain/dates';
import { uuidv7 } from '@/domain/ids';
import { phaseForDate, validatePhase, type TrainingPhase } from '@/domain/phases';
import { sessionsKcal } from '@/domain/training';
import type { AppDb } from '@/db/types';
import { dayPlans, trainingPhases, type TrainingPhaseRow } from '@/db/schema';

import { ensureDaySnapshot } from './day-plans';

export const phasesQuery = (db: AppDb) =>
  db.select().from(trainingPhases).where(isNull(trainingPhases.deletedAt)).orderBy(asc(trainingPhases.startDate));

export const rowToPhase = (r: TrainingPhaseRow): TrainingPhase => ({
  id: r.id,
  name: r.name,
  color: r.color,
  startDate: r.startDate,
  endDate: r.endDate,
  plan: r.plan,
});

export const listPhases = (db: AppDb): TrainingPhase[] => phasesQuery(db).all().map(rowToPhase);

export function savePhase(
  db: AppDb,
  input: Omit<TrainingPhase, 'id'> & { id?: string },
  now: number = Date.now(),
  today: DateKey = todayKey(),
): string {
  const error = validatePhase(input, listPhases(db));
  if (error) throw new Error(error);
  const id = input.id ?? uuidv7(now);
  const { startDate, endDate, color, plan } = input;
  const values = { name: input.name.trim(), color, startDate, endDate, plan, updatedAt: now, dirty: true };
  db.transaction((tx) => {
    tx.insert(trainingPhases)
      .values({ id, createdAt: now, ...values })
      .onConflictDoUpdate({ target: trainingPhases.id, set: values })
      .run();
    refreshPlannedDays(tx, today, now);
  });
  return id;
}

export function deletePhase(db: AppDb, id: string, now: number = Date.now(), today: DateKey = todayKey()): void {
  db.transaction((tx) => {
    tx.update(trainingPhases)
      .set({ deletedAt: now, updatedAt: now, dirty: true })
      .where(eq(trainingPhases.id, id))
      .run();
    refreshPlannedDays(tx, today, now);
  });
}

/**
 * Nach einer Planänderung: Tage ab heute, deren Ziele automatisch eingefroren wurden (erster Eintrag),
 * neu berechnen. Selbst gewählte Profile und Trainings sowie vergangene Tage bleiben unverändert.
 */
function refreshPlannedDays(db: AppDb, today: DateKey, now: number): void {
  const phases = listPhases(db);
  const rows = db
    .select()
    .from(dayPlans)
    .where(and(gte(dayPlans.date, today), isNull(dayPlans.deletedAt)))
    .all();
  for (const row of rows) {
    if (!row.snapshot) continue;
    const automatic = row.training
      ? row.training.source === 'plan'
      : row.snapshot.auto !== false && !!phaseForDate(phases, row.date);
    if (!automatic) continue;
    db.update(dayPlans)
      .set({
        profileId: null,
        snapshot: null,
        training: null,
        // eigene Anpassung (±) behalten
        energyDeltaKcal: row.energyDeltaKcal - sessionsKcal(row.training?.sessions),
      })
      .where(eq(dayPlans.date, row.date))
      .run();
    ensureDaySnapshot(db, row.date, now);
  }
}
