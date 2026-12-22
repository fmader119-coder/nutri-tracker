import { drizzle } from 'drizzle-orm/sql-js';
import { migrate } from 'drizzle-orm/sql-js/migrator';
import initSqlJs from 'sql.js';
import { beforeEach, describe, expect, it } from 'vitest';

import { addQuickEntry } from '@/data/diary';
import { resolveDay } from '@/data/day-plans';
import { seedDefaults } from '@/data/seed';
import { getSetting, setSetting } from '@/data/settings';
import { loadStatDays } from '@/data/stats';
import { logTraining } from '@/data/training-log';
import { deleteDiary } from '@/data/reset';
import { clearHistory, importHistory } from '@/data/nutrition-history';
import { parseNutritionText } from '@/domain/nutrition-import';
import { deleteWeight, latestWeight, setWeight, weightsQuery } from '@/data/weights';
import * as schema from '@/db/schema';
import type { AppDb } from '@/db/types';
import { addDays } from '@/domain/dates';
import { DEFAULT_MEAL_PLAN, percentSum, visibleMeals, withSecondSnack } from '@/domain/diary';
import { mealAverages, previousRange, statSeries, statSummary } from '@/domain/stats';

let db: AppDb;
beforeEach(async () => {
  const SQL = await initSqlJs();
  const sqlJs = drizzle(new SQL.Database(), { schema });
  migrate(sqlJs, { migrationsFolder: './drizzle' });
  db = sqlJs as unknown as AppDb;
  seedDefaults(db);
  setWeight(db, '2026-12-01', 80);
});

const D = '2026-12-10';
const eat = (date: string, meal: 'breakfast' | 'lunch' | 'snack2', energy: number, protein = 10) =>
  addQuickEntry(db, { date, meal, energyKcal: energy, protein });

describe('Mahlzeitenverteilung', () => {
  it('zweiter Snack nimmt 10 % von der größten Mahlzeit und gibt sie zurück', () => {
    const on = withSecondSnack(DEFAULT_MEAL_PLAN, true);
    expect(on.percent).toEqual({ breakfast: 25, lunch: 25, dinner: 30, snack: 10, snack2: 10 });
    expect(percentSum(on)).toBe(100);
    const off = withSecondSnack(on, false);
    expect(percentSum(off)).toBe(100);
    expect(off.percent.snack2).toBe(0);
  });

  it('zeigt den abgeschalteten zweiten Snack nur an Tagen mit Einträgen', () => {
    expect(visibleMeals(DEFAULT_MEAL_PLAN)).not.toContain('snack2');
    expect(visibleMeals(DEFAULT_MEAL_PLAN, [{ meal: 'snack2' }])).toContain('snack2');
  });

  it('wird gespeichert und bestimmt die Mahlzeitenziele', () => {
    setSetting(db, 'mealPlan', withSecondSnack(DEFAULT_MEAL_PLAN, true));
    expect(getSetting(db, 'mealPlan').secondSnack).toBe(true);
    eat(D, 'snack2', 200);
    const day = loadStatDays(db, D, D).get(D)!;
    expect(day.byMeal!.snack2.energy.target).toBeCloseTo(day.energy!.target * 0.1);
  });
});

describe('Statistik', () => {
  it('nimmt dieselben Tagesziele wie das Tagebuch, auch mit geloggtem Training', () => {
    eat(D, 'lunch', 800);
    logTraining(db, { date: D, sport: 'strength', minutes: 60, rpe: 6 });
    eat(addDays(D, 1), 'lunch', 900);
    const days = loadStatDays(db, D, addDays(D, 1));
    for (const date of [D, addDays(D, 1)]) {
      expect(days.get(date)!.energy!.target).toBe(resolveDay(db, date).targets.energyKcal);
    }
  });

  it('lässt Tage ohne Einträge leer, statt sie als 0 zu zählen', () => {
    eat(D, 'breakfast', 500, 30);
    eat(D, 'lunch', 700, 50);
    eat(addDays(D, 2), 'lunch', 1000, 40);
    const to = addDays(D, 2);
    const days = loadStatDays(db, D, to);
    expect(statSeries(days, D, to, 'day', 'energy').map((p) => p.value)).toEqual([1200, null, 1000]);
    expect(statSeries(days, D, to, 'lunch', 'protein').map((p) => p.value)).toEqual([50, null, 40]);
    expect(statSummary(days, D, to, 'day', 'energy')).toMatchObject({ average: 1100, days: 2 });
    // der laufende Tag verfälscht den Durchschnitt nicht
    expect(statSummary(days, D, to, 'day', 'energy', to)).toMatchObject({ average: 1200, days: 1 });
    const meals = mealAverages(days, D, to, 'energy');
    expect(meals.map((m) => m.average)).toEqual([250, 850, 0, 0, 0]);
  });

  it('fasst lange Zeiträume zu Wochen zusammen', () => {
    eat('2026-12-07', 'lunch', 1000); // Montag
    eat('2026-12-08', 'lunch', 2000);
    const days = loadStatDays(db, '2026-11-01', '2026-12-13');
    const weeks = statSeries(days, '2026-11-01', '2026-12-13', 'day', 'energy');
    expect(weeks).toHaveLength(7); // So 1. Nov. + 6 volle Wochen
    expect(weeks.at(-1)).toMatchObject({ from: '2026-12-07', to: '2026-12-13', value: 1500, days: 2 });
  });

  it('vergleicht mit dem gleich langen Zeitraum davor', () => {
    expect(previousRange('2026-12-08', '2026-12-14')).toEqual({ from: '2026-12-01', to: '2026-12-07' });
  });
});

it('Gewicht: pro Tag eintragen, ändern, löschen', () => {
  setWeight(db, D, 79);
  setWeight(db, D, 78.5);
  expect(
    weightsQuery(db)
      .all()
      .map((w) => w.weightKg),
  ).toEqual([80, 78.5]);
  deleteWeight(db, D);
  expect(latestWeight(db, D)).toBe(80);
  setWeight(db, D, 78);
  expect(latestWeight(db, D)).toBe(78);
});

describe('Alte Werte aus Apple Health', () => {
  it.each([
    ['17. Dez. 2026 um 00:00;2.180 kcal', 'energy', 2180],
    ['17. Dez. 2026 um 00:00;2.180,5 kcal', 'energy', 2180.5],
    ['17.12.2026, 00:00;2180,46', 'energy', 2180.5],
    ['2026-12-17T00:00:00+01:00;9121 kJ', 'energy', 2180],
    ['17. Dez. 2026 um 00:00;132,46 g', 'protein', 132.5],
    ['2026-12-17;45.123', 'fat', 45.1],
    ['17. Dez. 2026 um 08:10;10,5 g\n17. Dez. 2026 um 12:30;20 g', 'fat', 30.5],
  ] as const)('liest %j', (text, n, value) => {
    expect(parseNutritionText(text, n).days).toEqual([{ date: '2026-12-17', value }]);
  });

  it.each([
    // Punkt mit genau drei Nachkommastellen: früher als Tausender gelesen und der Tag verworfen
    ['480.123 kcal|810.5 kcal|2.345 kcal', [480.1, 810.5, 2.3]],
    ['480.123 kcal|2480 kcal', [480.1, 2480]],
    ['480.123 kcal|610.456 kcal', [480.1, 610.5]],
    ['2.480 kcal|980 kcal|2.112 kcal', [2480, 980, 2112]],
    ['2\u00a0480,5 kcal|980,25 kcal', [2480.5, 980.3]],
    ['2’480 kcal|2 112 kcal', [2480, 2112]],
    ['2,480.5 kcal|980.25 kcal', [2480.5, 980.3]],
  ])('erkennt das Zahlenformat aus dem ganzen Text: %s', (values, expected) => {
    const text = values.split('|').map((v, i) => `${14 + i}. Dez. 2026 um 00:00;${v}`);
    const result = parseNutritionText(text.join('\n'), 'energy');
    expect(result.days.map((d) => d.value)).toEqual(expected);
    expect(result.skipped).toEqual([]);
  });

  it('nennt unlesbare und fehlende Tage, statt sie still wegzulassen', () => {
    const text = '2026-12-14;2000 kcal\n2026-12-15;\n2026-12-16;99999 kcal\n2026-12-18;2100 kcal';
    expect(parseNutritionText(text, 'energy')).toMatchObject({
      skipped: ['2026-12-15', '2026-12-16'],
      missing: ['2026-12-17'],
    });
  });

  it('lässt leere Tage weg und erkennt falsche Einheiten', () => {
    expect(parseNutritionText('2026-12-17;0 kcal', 'energy').days).toEqual([]);
    expect(parseNutritionText('2026-12-17;72,4 kg', 'protein').error).toMatch(/kg/);
    expect(parseNutritionText('2026-12-17;2.180 kcal', 'protein').error).toMatch(/Kalorien/);
    expect(parseNutritionText('2026-12-17;120 g', 'energy').error).toMatch(/Gramm/);
  });

  it('zählt in der Statistik ohne Ziel; eigene Einträge haben Vorrang', () => {
    const next = addDays(D, 1);
    importHistory(db, 'energy', [
      { date: D, value: 2000 },
      { date: next, value: 9999 },
    ]);
    importHistory(db, 'protein', [{ date: D, value: 120 }]);
    eat(next, 'lunch', 1000);
    const days = loadStatDays(db, D, next);
    expect(statSeries(days, D, next, 'day', 'energy').map((p) => p.value)).toEqual([2000, 1000]);
    expect(statSeries(days, D, next, 'day', 'protein')[0]).toMatchObject({ value: 120, target: null });
    expect(statSeries(days, D, next, 'day', 'fat')[0].value).toBeNull();
    expect(statSeries(days, D, next, 'lunch', 'energy').map((p) => p.value)).toEqual([null, 1000]);
    expect(statSummary(days, D, next, 'day', 'energy')).toMatchObject({ average: 1500, days: 2, targetDays: 1 });
    clearHistory(db);
    expect(loadStatDays(db, D, next).size).toBe(1);
  });
});

it('löscht nur die Tagebucheinträge', () => {
  eat(D, 'lunch', 800);
  logTraining(db, { date: D, sport: 'climbing', minutes: 60, rpe: 6 });
  importHistory(db, 'energy', [{ date: '2026-12-02', value: 2000 }]);
  deleteDiary(db);
  expect(db.select().from(schema.diaryEntries).all()).toEqual([]);
  expect([...loadStatDays(db, '2026-01-01', '2026-12-31').keys()]).toEqual(['2026-12-02']);
  expect(db.select().from(schema.trainings).all()).toHaveLength(1);
  expect(latestWeight(db, D)).toBe(80);
});
