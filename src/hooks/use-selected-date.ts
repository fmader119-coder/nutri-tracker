import { useSyncExternalStore } from 'react';
import { AppState } from 'react-native';

import { todayKey, type DateKey } from '@/domain/dates';

/** Gewählter Tag, gemeinsam für Tagebuch und Kalender. null = heute (läuft über Mitternacht mit). */
let selected: DateKey | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export function selectDate(date: DateKey): void {
  selected = date === todayKey() ? null : date;
  emit();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  // Zurück in der App: vielleicht hat inzwischen ein neuer Tag begonnen
  const sub = AppState.addEventListener('change', (s) => s === 'active' && listener());
  return () => {
    listeners.delete(listener);
    sub.remove();
  };
}

export const useSelectedDate = (): DateKey => useSyncExternalStore(subscribe, () => selected ?? todayKey());
