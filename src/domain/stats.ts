/**
 * Statistik: Werte pro Tag (oder Woche) für einen Nährwert und eine Mahlzeit bzw. den ganzen Tag.
 */
import { addDays, daysBetween, formatShortDate, isoWeekday, type DateKey } from './dates';
import { MEALS, type Meal, type MealProgress, type Progress } from './diary';

export const STAT_NUTRIENTS = ['energy', 'protein', 'fat', 'carbs'] as const;
export type StatNutrient = (typeof STAT_NUTRIENTS)[number];
export const STAT_NUTRIENT_LABEL: Record<StatNutrient, string> = {
  energy: 'Kalorien',
  protein: 'Protein',
  fat: 'Fett',
  carbs: 'Kohlenhydrate',
};
export const statUnit = (n: StatNutrient) => (n === 'energy' ? 'kcal' : 'g');

export type StatScope = 'day' | Meal;

/** Eigene Einträge (`DaySummary`) oder importierte Tagessummen: ohne Mahlzeiten und eventuell unvollständig. */
export type StatDay = Partial<Record<StatNutrient, Progress>> & {
  byMeal?: Record<Meal, MealProgress>;
  imported?: true;
};

/** Tage mit Einträgen; alle anderen fehlen (nicht eingetragen ist nicht dasselbe wie 0 kcal). */
export type StatDays = ReadonlyMap<DateKey, StatDay>;

/** undefined = für diesen Tag nicht bekannt */
export const statValue = (s: StatDay | undefined, scope: StatScope, n: StatNutrient): Progress | undefined =>
  scope === 'day' ? s?.[n] : s?.byMeal?.[scope][n];

/** Durchschnitt der Ziele; importierte Tage haben keines (0). */
const meanTarget = (xs: Progress[]) => mean(xs.map((x) => x.target).filter((t) => t > 0));

const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

export interface StatPoint {
  /** erster Tag */
  from: DateKey;
  /** letzter Tag (bei Wochen) */
  to: DateKey;
  /** Durchschnitt pro eingetragenem Tag; null = nichts eingetragen */
  value: number | null;
  target: number | null;
  days: number;
}

export const dateRange = (from: DateKey, to: DateKey): DateKey[] =>
  Array.from({ length: Math.max(0, daysBetween(from, to) + 1) }, (_, i) => addDays(from, i));

function point(days: StatDays, dates: DateKey[], scope: StatScope, n: StatNutrient): StatPoint {
  const found = dates.flatMap((d) => statValue(days.get(d), scope, n) ?? []);
  return {
    from: dates[0],
    to: dates[dates.length - 1],
    value: mean(found.map((p) => p.consumed)),
    target: meanTarget(found),
    days: found.length,
  };
}

/** Ein Wert pro Tag; ab gut einem Monat der Wochendurchschnitt, damit die Balken lesbar bleiben. */
export function statSeries(days: StatDays, from: DateKey, to: DateKey, scope: StatScope, n: StatNutrient): StatPoint[] {
  const dates = dateRange(from, to);
  if (dates.length <= 31) return dates.map((d) => point(days, [d], scope, n));
  const weeks: DateKey[][] = [];
  for (const d of dates) {
    if (!weeks.length || isoWeekday(d) === 1) weeks.push([]);
    weeks[weeks.length - 1].push(d);
  }
  return weeks.map((w) => point(days, w, scope, n));
}

export interface StatSummary {
  average: number | null;
  target: number | null;
  days: number;
  /** Tage, für die es ein Ziel gibt */
  targetDays: number;
  /** davon im Bereich ±10 % um das Ziel */
  onTarget: number;
}

/** Durchschnitt des Zeitraums. `skip` lässt den laufenden Tag aus, solange er nicht der einzige ist. */
export function statSummary(
  days: StatDays,
  from: DateKey,
  to: DateKey,
  scope: StatScope,
  n: StatNutrient,
  skip?: DateKey,
): StatSummary {
  const logged = dateRange(from, to).filter((d) => statValue(days.get(d), scope, n));
  const dates = logged.length > 1 ? logged.filter((d) => d !== skip) : logged;
  const values = dates.map((d) => statValue(days.get(d), scope, n)!);
  return {
    average: mean(values.map((v) => v.consumed)),
    target: meanTarget(values),
    days: values.length,
    targetDays: values.filter((v) => v.target > 0).length,
    onTarget: values.filter((v) => v.target > 0 && Math.abs(v.ratio - 1) <= 0.1).length,
  };
}

/** Gleich langer Zeitraum direkt davor. */
export const previousRange = (from: DateKey, to: DateKey) => {
  const length = daysBetween(from, to) + 1;
  return { from: addDays(from, -length), to: addDays(from, -1) };
};

/** Durchschnitt je Mahlzeit über den Zeitraum. */
export const mealAverages = (
  days: StatDays,
  from: DateKey,
  to: DateKey,
  n: StatNutrient,
  skip?: DateKey,
): { meal: Meal; average: number; target: number }[] =>
  MEALS.map((meal) => {
    const s = statSummary(days, from, to, meal, n, skip);
    return { meal, average: s.average ?? 0, target: s.target ?? 0 };
  });

export const pointLabel = (p: StatPoint) =>
  p.from === p.to ? formatShortDate(p.from) : `${formatShortDate(p.from)} – ${formatShortDate(p.to)}`;
