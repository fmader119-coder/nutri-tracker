import { dayPlanQuery, dayPlansQuery, rowToDayPlan } from '@/data/day-plans';
import { entriesForDateQuery } from '@/data/diary';
import { profilesQuery, rowToProfile } from '@/data/profiles';
import { parseSettings, settingsQuery } from '@/data/settings';
import { phasesQuery, rowToPhase } from '@/data/phases';
import { loggedQuery, sumLogged, trainingRates, trainingsForDateQuery } from '@/data/trainings';
import { latestWeightQuery } from '@/data/weights';
import { db } from '@/db/client';
import { useLiveQuery } from '@/db/live';
import {
  bodyWeights,
  dayPlans,
  diaryEntries,
  goalProfiles,
  settings as settingsTable,
  trainingPhases,
  trainings,
} from '@/db/schema';
import type { DateKey } from '@/domain/dates';
import { resolveDayTargets, sortProfiles, usesPlan } from '@/domain/day-plan';
import { summarizeDay, visibleMeals } from '@/domain/diary';
import { plannedTraining } from '@/domain/phases';
import { bakedKcal, estimateDay, matchSessions } from '@/domain/training';

/** Reaktive Profile + Einstellungen (Wochenplan, Standardprofil). */
export function useProfiles() {
  const profileRows = useLiveQuery(() => profilesQuery(db).all(), [goalProfiles]);
  const settingRows = useLiveQuery(() => settingsQuery(db).all(), [settingsTable]);
  const all = profileRows.map(rowToProfile);
  return {
    all,
    active: sortProfiles(all.filter((p) => !p.archivedAt)),
    settings: parseSettings(settingRows),
  };
}

export function useBodyWeight(date: DateKey): number | undefined {
  return useLiveQuery(() => latestWeightQuery(db, date).get(), [bodyWeights])?.weightKg;
}

/** Trainingsphasen nach Beginn sortiert. */
export function usePhases() {
  return useLiveQuery(() => phasesQuery(db).all(), [trainingPhases]).map(rowToPhase);
}

/** Festgelegte bzw. eingefrorene Tage nach Datum (für den Kalender). */
export function useDayPlanRows() {
  const rows = useLiveQuery(() => dayPlansQuery(db).all(), [dayPlans]);
  return new Map(rows.map((r) => [r.date, r]));
}

/** Geloggte Trainings nach Datum (für den Kalender). */
export function useLoggedByDate() {
  const rows = useLiveQuery(() => loggedQuery(db).all(), [trainings]);
  const map = new Map<DateKey, typeof rows>();
  for (const r of rows) map.set(r.date, [...(map.get(r.date) ?? []), r]);
  return map;
}

/** Eigene kcal/min je Sportart (für Schätzungen). */
export function useTrainingRates() {
  return useLiveQuery(() => trainingRates(db), [trainings]);
}

/** Alles, was die Tagebuch-Ansicht für einen Tag braucht – aktualisiert sich bei jeder DB-Änderung. */
export function useDay(date: DateKey) {
  const { all, active, settings } = useProfiles();
  const planRow = useLiveQuery(() => dayPlanQuery(db, date).get(), [dayPlans]);
  const entries = useLiveQuery(() => entriesForDateQuery(db, date).all(), [diaryEntries]);
  const bodyWeightKg = useBodyWeight(date);

  const phases = usePhases();
  const rates = useTrainingRates();

  const dayPlan = rowToDayPlan(planRow);
  const planned = usesPlan(dayPlan) ? plannedTraining(phases, date, bodyWeightKg, rates) : null;
  const logged = useLiveQuery(() => trainingsForDateQuery(db, date).all(), [trainings]).filter((t) => t.rpe != null);
  /** Was theoretisch ansteht: Auswahl für den Tag, sonst laut Phase */
  const stored = (dayPlan ? planRow?.training : null) ?? planned;
  // Vorschau immer mit aktuellem Gewicht und aktuellen Annahmen
  const training = stored?.theoretical
    ? { ...stored, sessions: estimateDay(stored.sessions, bodyWeightKg, rates).sessions }
    : stored;
  const day = resolveDayTargets({
    date,
    dayPlan,
    profiles: all,
    schedule: settings.weekSchedule,
    defaultProfileId: settings.defaultProfileId,
    bodyWeightKg,
    planned,
    loggedKcal: sumLogged(logged),
  });
  /** Eigene Anpassung ohne das Training */
  const manualDelta = (dayPlan?.energyDeltaKcal ?? 0) - bakedKcal(dayPlan ? planRow?.training : null);
  /** kcal aus Trainings, die im Ziel stecken */
  const trainingKcal = day.energyDeltaKcal - manualDelta;
  const sessions = matchSessions(training?.sessions ?? [], logged);
  const summary = summarizeDay(entries, day.targets, settings.mealPlan);
  const meals = visibleMeals(settings.mealPlan, entries);

  return {
    day,
    dayPlan,
    training,
    sessions,
    trainingKcal,
    manualDelta,
    meals,
    phases,
    summary,
    entries,
    profiles: active,
    settings,
    bodyWeightKg,
  };
}
