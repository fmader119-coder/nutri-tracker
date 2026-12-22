import { router, useLocalSearchParams } from 'expo-router';

import type { AddTarget } from '@/data/collections';
import { todayKey } from '@/domain/dates';
import { MEALS, type Meal } from '@/domain/diary';

/** Diese Parameter reichen alle Bildschirme rund ums Hinzufügen weiter. `to=draft`: ins Rezept bzw. in die Mahlzeit. */
export type AddParams = { date: string; meal: Meal; to?: 'draft' };

export function useAddTarget(): { target: AddTarget; params: AddParams } {
  const p = useLocalSearchParams<{ date?: string; meal?: Meal; to?: string }>();
  const date = p.date ?? todayKey();
  const meal = p.meal && MEALS.includes(p.meal) ? p.meal : 'snack';
  const draft = p.to === 'draft';
  return { target: { date, meal, draft }, params: { date, meal, ...(draft ? { to: 'draft' as const } : {}) } };
}

/** Eine Ebene zurück; direkt geöffnet (z. B. nach dem Neuladen) zur Mahlzeit. */
export function goBack({ date, meal, to }: AddParams): void {
  if (router.canGoBack()) router.back();
  else if (to) router.replace({ pathname: '/collection', params: { date, meal } });
  else router.replace({ pathname: '/meal/[meal]', params: { meal, date } });
}
