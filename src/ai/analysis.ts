/**
 * Auswertung von FIT-Trainings im Hintergrund: Das Training ist sofort gespeichert,
 * die KI verfeinert die kcal, sobald sie geantwortet hat – auch wenn der Bildschirm schon zu ist.
 */
import { useSyncExternalStore } from 'react';

import { applyAssessment, kcalReferences } from '@/data/training-log';
import { getTraining, trainingsQuery } from '@/data/trainings';
import { db } from '@/db/client';

import { AiError, assessTraining } from './index';

export interface AnalysisState {
  busy: boolean;
  error: string | null;
}

const IDLE: AnalysisState = { busy: false, error: null };
const states = new Map<string, AnalysisState>();
const listeners = new Set<() => void>();

const set = (id: string, state: AnalysisState) => {
  states.set(id, state);
  listeners.forEach((l) => l());
};
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};

export const useAnalysis = (id: string | undefined): AnalysisState =>
  useSyncExternalStore(subscribe, () => (id ? states.get(id) : undefined) ?? IDLE);

export async function analyzeTraining(id: string): Promise<void> {
  const row = getTraining(db, id);
  if (!row) return;
  const mine: AnalysisState = { busy: true, error: null };
  set(id, mine);
  // Inzwischen neu gestartet (z. B. nach dem Bearbeiten)? Dann gilt nur die neuere Auswertung.
  const current = () => states.get(id) === mine;
  try {
    const history = trainingsQuery(db, row.sport)
      .all()
      .filter((h) => h.id !== id && h.startedAt < row.startedAt);
    const result = await assessTraining(row, history, kcalReferences(db, row));
    if (!current()) return;
    if (getTraining(db, id)?.updatedAt === row.updatedAt) applyAssessment(db, row, result);
    set(id, IDLE);
  } catch (e) {
    if (!current()) return;
    set(id, {
      busy: false,
      error: e instanceof AiError ? e.message : `Unerwarteter Fehler: ${(e as Error).message}`,
    });
  }
}
