import { eq, isNull } from 'drizzle-orm';

import type { DateKey } from '@/domain/dates';
import {
  createSnapshot,
  FALLBACK_SPEC,
  pickProfile,
  resolveDayTargets,
  usesPlan,
  type DayPlan,
  type DayTargets,
} from '@/domain/day-plan';
import { plannedTraining } from '@/domain/phases';
import { sessionsKcal, type DayTraining } from '@/domain/training';
import type { AppDb } from '@/db/types';
import { dayPlans, type DayPlanRow } from '@/db/schema';

import { listPhases } from './phases';
import { getProfile, listProfiles } from './profiles';
import { getSetting } from './settings';
import { trainingRates } from './trainings';
import { latestWeight } from './weights';

export function rowToDayPlan(row: DayPlanRow | undefined | null): DayPlan | null {
  if (!row || row.deletedAt) return null;
  return {
    date: row.date,
    profileId: row.profileId,
    snapshot: row.snapshot ?? null,
    energyDeltaKcal: row.energyDeltaKcal,
  };
}

export const dayPlanQuery = (db: AppDb, date: DateKey) => db.select().from(dayPlans).where(eq(dayPlans.date, date));

/** Alle Tage, für die etwas festgelegt oder eingefroren ist. */
export const dayPlansQuery = (db: AppDb) => db.select().from(dayPlans).where(isNull(dayPlans.deletedAt));

export function getDayTraining(db: AppDb, date: DateKey): DayTraining | null {
  const row = dayPlanQuery(db, date).get();
  return row && !row.deletedAt ? (row.training ?? null) : null;
}

/**
 * Trainingstag übernehmen (Vorlage oder von Claude): Basis ist das Ruhetag-/Standardprofil,
 * der geschätzte Mehrverbrauch der Einheiten kommt als kcal-Anpassung dazu.
 */
export function setDayTraining(db: AppDb, date: DateKey, training: DayTraining, now: number = Date.now()): void {
  const baseId = getSetting(db, 'defaultProfileId');
  const base = baseId ? getProfile(db, baseId) : undefined;
  // Eigene Anpassung (±) behalten, nur das bisherige Training ersetzen
  const manual = (getDayPlan(db, date)?.energyDeltaKcal ?? 0) - sessionsKcal(getDayTraining(db, date)?.sessions);
  const total = manual + sessionsKcal(training.sessions);
  db.transaction((tx) => {
    if (base) {
      upsertDayPlan(tx, date, { profileId: base.id, snapshot: createSnapshot(base, latestWeight(tx, date), now) }, now);
    }
    upsertDayPlan(tx, date, { energyDeltaKcal: total, training }, now);
  });
}

/** Kein Training an diesem Tag: Ruhetag, auch wenn die Trainingsphase etwas vorsieht. */
export function clearDayTraining(db: AppDb, date: DateKey, now: number = Date.now()): void {
  setDayTraining(db, date, { label: 'Trainingsfrei', source: 'manual', sessions: [] }, now);
}

/** Training laut Trainingsphase (ohne Abweichungen des Tages). */
export function getPlannedTraining(db: AppDb, date: DateKey): DayTraining | null {
  return plannedTraining(listPhases(db), date, latestWeight(db, date), trainingRates(db));
}

export function getDayPlan(db: AppDb, date: DateKey): DayPlan | null {
  return rowToDayPlan(dayPlanQuery(db, date).get());
}

function upsertDayPlan(
  db: AppDb,
  date: DateKey,
  patch: Partial<Pick<DayPlanRow, 'profileId' | 'snapshot' | 'energyDeltaKcal' | 'training'>>,
  now: number,
): void {
  const existing = getDayPlan(db, date);
  const values = {
    profileId: patch.profileId !== undefined ? patch.profileId : (existing?.profileId ?? null),
    snapshot: patch.snapshot !== undefined ? patch.snapshot : (existing?.snapshot ?? null),
    energyDeltaKcal: patch.energyDeltaKcal ?? existing?.energyDeltaKcal ?? 0,
    training: patch.training !== undefined ? patch.training : (getDayTraining(db, date) ?? null),
  };
  db.insert(dayPlans)
    .values({ date, ...values, createdAt: now, updatedAt: now })
    .onConflictDoUpdate({
      target: dayPlans.date,
      set: { ...values, updatedAt: now, deletedAt: null, dirty: true },
    })
    .run();
}

/** Lädt alles, was zur Auflösung der Tagesziele nötig ist (außerhalb von React). */
export function resolveDay(db: AppDb, date: DateKey): DayTargets {
  return resolveDayTargets({
    date,
    dayPlan: getDayPlan(db, date),
    profiles: listProfiles(db),
    schedule: getSetting(db, 'weekSchedule'),
    defaultProfileId: getSetting(db, 'defaultProfileId'),
    bodyWeightKg: latestWeight(db, date),
    planned: getPlannedTraining(db, date),
  });
}

/**
 * Nutzer wählt für einen Tag ein Profil (z. B. „heute doppelt trainiert“).
 * Die Ziele werden sofort eingefroren.
 */
export function setDayProfile(db: AppDb, date: DateKey, profileId: string, now: number = Date.now()): void {
  const profile = getProfile(db, profileId);
  if (!profile) throw new Error('Profil nicht gefunden');
  // Das Profil ersetzt das Training des Tages; die eigene Anpassung (±) bleibt
  const training = getDayTraining(db, date);
  upsertDayPlan(
    db,
    date,
    {
      profileId,
      snapshot: createSnapshot(profile, latestWeight(db, date), now),
      training: null,
      energyDeltaKcal: (getDayPlan(db, date)?.energyDeltaKcal ?? 0) - sessionsKcal(training?.sessions),
    },
    now,
  );
}

/** Eigene Anpassung nur für diesen Tag, z. B. +300 kcal nach einem langen Lauf – zusätzlich zum Training. */
export function setDayEnergyDelta(db: AppDb, date: DateKey, deltaKcal: number, now: number = Date.now()): void {
  const training = getDayTraining(db, date);
  upsertDayPlan(db, date, { energyDeltaKcal: Math.round(deltaKcal) + sessionsKcal(training?.sessions) }, now);
}

/** Zurück zum Plan (Trainingsphase bzw. Wochenplan): Auswahl, Snapshot und Anpassung verwerfen. */
export function resetDay(db: AppDb, date: DateKey, now: number = Date.now()): void {
  db.update(dayPlans)
    .set({ profileId: null, snapshot: null, energyDeltaKcal: 0, training: null, updatedAt: now, dirty: true })
    .where(eq(dayPlans.date, date))
    .run();
}

/**
 * Friert die Ziele eines Tages ein, falls noch nicht geschehen – wird beim
 * ersten Tagebucheintrag aufgerufen. Spätere Profiländerungen verändern damit
 * keine vergangenen Tage mehr.
 */
export function ensureDaySnapshot(db: AppDb, date: DateKey, now: number = Date.now()): void {
  const plan = getDayPlan(db, date);
  if (plan?.snapshot) return;
  const planned = usesPlan(plan) ? getPlannedTraining(db, date) : null;
  const picked = pickProfile({
    date,
    dayPlan: plan,
    profiles: listProfiles(db),
    schedule: planned ? {} : getSetting(db, 'weekSchedule'),
    defaultProfileId: getSetting(db, 'defaultProfileId'),
  });
  const snapshot = createSnapshot(
    picked?.profile ?? { name: 'Standard', emoji: '🎯', spec: FALLBACK_SPEC },
    latestWeight(db, date),
    now,
    true,
  );
  const patch = { profileId: picked?.profile.id ?? null, snapshot };
  upsertDayPlan(
    db,
    date,
    planned
      ? {
          ...patch,
          training: planned,
          energyDeltaKcal: (plan?.energyDeltaKcal ?? 0) + sessionsKcal(planned.sessions),
        }
      : patch,
    now,
  );
}

/**
 * Nach dem Bearbeiten eines Profils: Ist der Tag mit diesem Profil eingefroren,
 * wird der Snapshot aktualisiert (gilt typischerweise für „heute“).
 */
export function refreshSnapshotIfUsing(db: AppDb, date: DateKey, profileId: string, now: number = Date.now()): void {
  const plan = getDayPlan(db, date);
  if (!plan?.snapshot) return;
  const effective = plan.profileId ?? null;
  if (effective !== profileId) return;
  const profile = getProfile(db, profileId);
  if (!profile) return;
  upsertDayPlan(db, date, { snapshot: createSnapshot(profile, latestWeight(db, date), now, plan.snapshot.auto) }, now);
}
