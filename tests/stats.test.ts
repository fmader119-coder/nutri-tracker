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
    expect(day.byMeal.snack2.energy.target).toBeCloseTo(day.energy.target * 0.1);
  });
});

describe('Statistik', () => {
  it('nimmt dieselben Tagesziele wie das Tagebuch, auch mit geloggtem Training', () => {
    eat(D, 'lunch', 800);
    logTraining(db, { date: D, sport: 'strength', minutes: 60, rpe: 6 });
    eat(addDays(D, 1), 'lunch', 900);
    const days = loadStatDays(db, D, addDays(D, 1));
    for (const date of [D, addDays(D, 1)]) {
      expect(days.get(date)!.energy.target).toBe(resolveDay(db, date).targets.energyKcal);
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
