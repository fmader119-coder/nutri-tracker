/**
 * Tagesprofile & Auflösung der Tagesziele.
 *
 * Priorität (höchste zuerst):
 *   1. Eingefrorener Snapshot des Tages (Ziele bleiben stabil, auch wenn das Profil später geändert wird)
 *   2. Für den Tag explizit gewähltes Profil
 *   3. Trainingsphase im Kalender: Standardprofil (Ruhetag)
 *      Dazu kommen immer die kcal der geloggten Trainings; geplante zählen nicht.
 *   4. Wochenplan (z. B. Mo/Mi/Fr = „1× Training“)
 *   5. Standardprofil
 *   6. Eingebauter Fallback
 * Zusätzlich kann pro Tag eine kcal-Anpassung (±) gesetzt werden.
 */
import { addDays, isoWeekday, type DateKey, type IsoWeekday } from './dates';
import { MACRO_KEYS, resolveGoalSpec, type GoalSpec, type ResolvedTargets } from './goals';
import { KCAL_PER_G } from './nutrients';
import type { DayTraining } from './training';

export interface GoalProfile {
  id: string;
  name: string;
  emoji: string;
  sortOrder: number;
  spec: GoalSpec;
  archivedAt?: number | null;
}

/** Wochentag → Profil-ID */
export type WeekSchedule = Partial<Record<IsoWeekday, string>>;

export interface DaySnapshot {
  profileName: string;
  emoji: string;
  spec: GoalSpec;
  bodyWeightKg?: number;
  takenAt: number;
  /** true = beim ersten Eintrag eingefroren, false = vom Nutzer für den Tag gewählt */
  auto?: boolean;
}

export interface DayPlan {
  date: DateKey;
  profileId: string | null;
  snapshot: DaySnapshot | null;
  energyDeltaKcal: number;
}

export type DayTargetSource = 'snapshot' | 'day' | 'plan' | 'schedule' | 'default' | 'fallback';

export interface DayTargets {
  date: DateKey;
  source: DayTargetSource;
  profileId: string | null;
  profileName: string;
  emoji: string;
  energyDeltaKcal: number;
  spec: GoalSpec;
  targets: ResolvedTargets;
}

export const FALLBACK_SPEC: GoalSpec = {
  energyKcal: 2000,
  protein: { mode: 'percent', value: 20 },
  fat: { mode: 'percent', value: 30 },
  carbs: { mode: 'remainder' },
};

export interface ResolveDayInput {
  date: DateKey;
  dayPlan?: DayPlan | null;
  profiles: readonly GoalProfile[];
  schedule: WeekSchedule;
  defaultProfileId?: string | null;
  bodyWeightKg?: number;
  /** Training laut Phase; null = keine Phase an diesem Tag */
  planned?: DayTraining | null;
  /** Netto-kcal der geloggten Trainings; null = nichts geloggt */
  loggedKcal?: number | null;
}

const isActive = (p: GoalProfile) => !p.archivedAt;

export function sortProfiles(profiles: readonly GoalProfile[]): GoalProfile[] {
  return [...profiles].sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));
}

/** Welches Profil gilt für den Tag (ohne Snapshot)? */
export function pickProfile(
  input: Omit<ResolveDayInput, 'bodyWeightKg'>,
): { profile: GoalProfile; source: Exclude<DayTargetSource, 'snapshot' | 'plan' | 'fallback'> } | null {
  const byId = new Map(input.profiles.map((p) => [p.id, p]));

  const explicit = input.dayPlan?.profileId ? byId.get(input.dayPlan.profileId) : undefined;
  if (explicit) return { profile: explicit, source: 'day' };

  const scheduledId = input.schedule[isoWeekday(input.date)];
  const scheduled = scheduledId ? byId.get(scheduledId) : undefined;
  if (scheduled && isActive(scheduled)) return { profile: scheduled, source: 'schedule' };

  const def = input.defaultProfileId ? byId.get(input.defaultProfileId) : undefined;
  if (def && isActive(def)) return { profile: def, source: 'default' };

  const first = sortProfiles(input.profiles.filter(isActive))[0];
  return first ? { profile: first, source: 'default' } : null;
}

/**
 * Wendet eine kcal-Anpassung an. Gibt es ein flexibles Makro (Rest oder %),
 * passt sich dieses automatisch an. Sind alle Makros fest in Gramm, wandert
 * die Anpassung in die Kohlenhydrate – das entspricht dem üblichen Vorgehen
 * an Trainingstagen.
 */
export function applyEnergyDelta(spec: GoalSpec, deltaKcal: number): GoalSpec {
  if (!deltaKcal) return spec;
  const next: GoalSpec = { ...spec, energyKcal: Math.max(0, spec.energyKcal + deltaKcal) };
  const flexible = MACRO_KEYS.some((k) => spec[k].mode === 'remainder' || spec[k].mode === 'percent');
  if (!flexible && spec.carbs.mode === 'grams') {
    next.carbs = {
      mode: 'grams',
      value: Math.max(0, spec.carbs.value + deltaKcal / KCAL_PER_G.carbs),
    };
  }
  return next;
}

/** Gilt für den Tag die Trainingsphase? Nicht, wenn schon etwas gewählt oder eingefroren wurde. */
export const usesPlan = (dayPlan: DayPlan | null | undefined): boolean => !dayPlan?.snapshot && !dayPlan?.profileId;

export function resolveDayTargets(input: ResolveDayInput): DayTargets {
  const delta = (input.dayPlan?.energyDeltaKcal ?? 0) + (input.loggedKcal ?? 0);
  const snapshot = input.dayPlan?.snapshot;

  if (snapshot) {
    const spec = applyEnergyDelta(snapshot.spec, delta);
    return {
      date: input.date,
      source: 'snapshot',
      profileId: input.dayPlan?.profileId ?? null,
      profileName: snapshot.profileName,
      emoji: snapshot.emoji,
      energyDeltaKcal: delta,
      spec,
      // Das Gewicht gilt je Datum und ist damit stabil; so zählt auch eines, das erst nach dem ersten Eintrag kommt
      targets: resolveGoalSpec(spec, { bodyWeightKg: input.bodyWeightKg ?? snapshot.bodyWeightKg }),
    };
  }

  const planned = usesPlan(input.dayPlan) ? input.planned : null;
  // Basis ist der Ruhetag, sobald einzeln geplant oder geloggt wird – sonst zählte das Training doppelt
  const picked = pickProfile(planned || input.loggedKcal != null ? { ...input, schedule: {} } : input);
  const base = picked?.profile.spec ?? FALLBACK_SPEC;
  const spec = applyEnergyDelta(base, delta);
  return {
    date: input.date,
    source: planned ? 'plan' : (picked?.source ?? 'fallback'),
    profileId: picked?.profile.id ?? null,
    profileName: picked?.profile.name ?? 'Standard',
    emoji: picked?.profile.emoji ?? '🎯',
    energyDeltaKcal: delta,
    spec,
    targets: resolveGoalSpec(spec, { bodyWeightKg: input.bodyWeightKg }),
  };
}

/** Friert die aktuell gültigen Ziele eines Tages ein (z. B. beim ersten Eintrag). */
export function createSnapshot(
  profile: Pick<GoalProfile, 'name' | 'emoji' | 'spec'>,
  bodyWeightKg: number | undefined,
  now: number = Date.now(),
  auto = false,
): DaySnapshot {
  return {
    profileName: profile.name,
    emoji: profile.emoji,
    spec: structuredCloneSpec(profile.spec),
    bodyWeightKg,
    takenAt: now,
    auto,
  };
}

function structuredCloneSpec(spec: GoalSpec): GoalSpec {
  return JSON.parse(JSON.stringify(spec)) as GoalSpec;
}

/** Vorschau für die Wochenansicht: welches Profil gilt an den nächsten `days` Tagen? */
export function previewWeek(
  start: DateKey,
  days: number,
  input: Omit<ResolveDayInput, 'date' | 'dayPlan'> & { dayPlans: ReadonlyMap<DateKey, DayPlan> },
): DayTargets[] {
  return Array.from({ length: days }, (_, i) => {
    const date = addDays(start, i);
    return resolveDayTargets({ ...input, date, dayPlan: input.dayPlans.get(date) ?? null });
  });
}

export const DEFAULT_PROFILES: readonly Omit<GoalProfile, 'id'>[] = [
  {
    name: 'Ruhetag',
    emoji: '🛋️',
    sortOrder: 0,
    spec: {
      energyKcal: 2200,
      protein: { mode: 'perKg', value: 2.0 },
      fat: { mode: 'percent', value: 30 },
      carbs: { mode: 'remainder' },
      fiberG: 30,
    },
  },
  {
    name: '1× Training',
    emoji: '🏋️',
    sortOrder: 1,
    spec: {
      energyKcal: 2700,
      protein: { mode: 'perKg', value: 2.0 },
      fat: { mode: 'percent', value: 25 },
      carbs: { mode: 'remainder' },
      fiberG: 30,
    },
  },
  {
    name: '2× Training',
    emoji: '🔥',
    sortOrder: 2,
    spec: {
      energyKcal: 3200,
      protein: { mode: 'perKg', value: 2.0 },
      fat: { mode: 'percent', value: 25 },
      carbs: { mode: 'remainder' },
      fiberG: 35,
    },
  },
];
