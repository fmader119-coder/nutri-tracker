import { dayPlanQuery } from '@/data/day-plans';
import { localQuery } from '@/data/local';
import { rowToTemplate, templatesQuery, trainingQuery, trainingsForDateQuery, trainingsQuery } from '@/data/trainings';
import { db } from '@/db/client';
import { useLiveQuery } from '@/db/live';
import { dayPlans, syncState, trainings, trainingTemplates } from '@/db/schema';
import type { DateKey } from '@/domain/dates';
import { personalRates, type Sport } from '@/domain/training';

export function useTemplates() {
  return useLiveQuery(() => templatesQuery(db).all(), [trainingTemplates]).map(rowToTemplate);
}

export function useTrainings(sport?: Sport) {
  return useLiveQuery(() => trainingsQuery(db, sport).all(), [trainings]);
}

export function useTrainingsForDate(date: DateKey) {
  return useLiveQuery(() => trainingsForDateQuery(db, date).all(), [trainings]);
}

export function useTraining(id: string) {
  const row = useLiveQuery(() => trainingQuery(db, id).get(), [trainings]);
  return row && !row.deletedAt ? row : undefined;
}

/** Geplante Einheiten des Tages (aus dem Tagesplan). */
export function useDayTraining(date: DateKey) {
  const row = useLiveQuery(() => dayPlanQuery(db, date).get(), [dayPlans]);
  return row && !row.deletedAt ? (row.training ?? null) : null;
}

/** Eigene kcal/min je Sportart (für Schätzungen). */
export function useTrainingRates() {
  return personalRates(useTrainings());
}

export function useLocalValue(key: 'anthropicApiKey' | 'maxHr') {
  return useLiveQuery(() => localQuery(db, key).get(), [syncState])?.value ?? null;
}
