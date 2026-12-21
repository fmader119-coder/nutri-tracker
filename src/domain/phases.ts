/**
 * Trainingsphasen: ein Zeitraum mit einem Wochenplan, der sich wiederholt.
 * Der Plan sagt, was ansteht und was es ungefähr verbraucht. Zum Tagesziel (Standardprofil = Ruhetag)
 * kommt der Mehrverbrauch erst, wenn die Einheit mit Dauer und RPE geloggt ist.
 */
import { daysBetween, isDateKey, ISO_WEEKDAYS, isoWeekday, type DateKey, type IsoWeekday } from './dates';
import { estimateDay, type DayTraining, type PlannedSession, type Sport } from './training';

export type PhasePlan = Partial<Record<IsoWeekday, PlannedSession[]>>;

export interface TrainingPhase {
  id: string;
  name: string;
  color: PhaseColor;
  startDate: DateKey;
  /** letzter Tag (einschließlich) */
  endDate: DateKey;
  plan: PhasePlan;
}

export const PHASE_COLORS = ['blue', 'amber', 'violet', 'green'] as const;
export type PhaseColor = (typeof PHASE_COLORS)[number];
export const PHASE_NAMES = ['Aufbau', 'Kraft', 'Ausdauer', 'Wettkampf', 'Entlastung'] as const;

export const phaseForDate = (phases: readonly TrainingPhase[], date: DateKey): TrainingPhase | undefined =>
  phases.find((p) => p.startDate <= date && date <= p.endDate);

/** „Woche 2 von 6“ – gezählt ab dem ersten Tag der Phase. */
export function phaseWeek(phase: Pick<TrainingPhase, 'startDate' | 'endDate'>, date: DateKey) {
  return {
    week: Math.floor(daysBetween(phase.startDate, date) / 7) + 1,
    weeks: Math.ceil((daysBetween(phase.startDate, phase.endDate) + 1) / 7),
  };
}

/** Was laut Phase an diesem Tag ansteht; null = keine Phase, leere Einheiten = Ruhetag in der Phase. */
export function plannedTraining(
  phases: readonly TrainingPhase[],
  date: DateKey,
  weightKg: number | undefined,
  rates: Partial<Record<Sport, number>>,
): DayTraining | null {
  const phase = phaseForDate(phases, date);
  if (!phase) return null;
  const { sessions } = estimateDay(phase.plan[isoWeekday(date)] ?? [], weightKg, rates);
  return {
    label: sessions.length ? phase.name : `${phase.name} · Ruhetag`,
    source: 'plan',
    theoretical: true,
    sessions,
  };
}

export function weekSummary(plan: PhasePlan, weightKg: number | undefined, rates: Partial<Record<Sport, number>>) {
  const { sessions, totalKcal } = estimateDay(
    ISO_WEEKDAYS.flatMap((d) => plan[d] ?? []),
    weightKg,
    rates,
  );
  return {
    count: sessions.length,
    minutes: sessions.reduce((sum, s) => sum + s.minutes, 0),
    kcalPerDay: Math.round(totalKcal / 7),
  };
}

/** Fehlermeldung oder null. Phasen dürfen sich nicht überschneiden, sonst wäre der Tagesplan mehrdeutig. */
export function validatePhase(
  phase: Omit<TrainingPhase, 'id'> & { id?: string },
  others: readonly TrainingPhase[],
): string | null {
  if (!phase.name.trim()) return 'Bitte einen Namen angeben.';
  if (!isDateKey(phase.startDate) || !isDateKey(phase.endDate)) return 'Bitte Beginn und Ende wählen.';
  if (phase.endDate < phase.startDate) return 'Das Ende liegt vor dem Beginn.';
  const clash = others.find((o) => o.id !== phase.id && o.startDate <= phase.endDate && phase.startDate <= o.endDate);
  return clash ? `Der Zeitraum überschneidet sich mit „${clash.name}“.` : null;
}
