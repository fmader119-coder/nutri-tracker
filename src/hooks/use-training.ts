import { localQuery, type LocalKey } from '@/data/local';
import { rowToTemplate, templatesQuery, trainingQuery, trainingsForDateQuery, trainingsQuery } from '@/data/trainings';
import { db } from '@/db/client';
import { useLiveQuery } from '@/db/live';
import { syncState, trainings, trainingTemplates } from '@/db/schema';
import type { DateKey } from '@/domain/dates';
import type { Sport } from '@/domain/training';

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

export function useLocalValue(key: LocalKey) {
  return useLiveQuery(() => localQuery(db, key).get(), [syncState])?.value ?? null;
}
