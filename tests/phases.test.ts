import { drizzle } from 'drizzle-orm/sql-js';
import { migrate } from 'drizzle-orm/sql-js/migrator';
import initSqlJs from 'sql.js';
import { beforeEach, describe, expect, it } from 'vitest';

import {
  clearDayTraining,
  ensureDaySnapshot,
  getDayTraining,
  resetDay,
  resolveDay,
  setDayEnergyDelta,
  setDayProfile,
  setDayTraining,
} from '@/data/day-plans';
import { deletePhase, listPhases, savePhase } from '@/data/phases';
import { listProfiles } from '@/data/profiles';
import { seedDefaults } from '@/data/seed';
import { setWeight } from '@/data/weights';
import type { AppDb } from '@/db/types';
import * as schema from '@/db/schema';
import { monthStart, monthWeeks } from '@/domain/dates';
import { phaseWeek, validatePhase, weekSummary, type TrainingPhase } from '@/domain/phases';
import { estimateDay, type PlannedSession } from '@/domain/training';

const climb: PlannedSession = { sport: 'climbing', slot: 'morning', minutes: 120, intensity: 'high' };
const gym: PlannedSession = { sport: 'strength', slot: 'evening', minutes: 60, intensity: 'moderate' };
const PHASE: Omit<TrainingPhase, 'id'> = {
  name: 'Aufbau',
  color: 'blue',
  startDate: '2026-12-21', // Montag
  endDate: '2027-01-17',
  plan: { 1: [climb, gym], 2: [gym], 5: [] },
};
const [MON, TUE, FRI] = ['2026-12-21', '2026-12-22', '2026-12-25'];
const kcal = (...s: PlannedSession[]) => estimateDay(s, 80).totalKcal;

describe('Kalender', () => {
  it('liefert volle Wochen von Montag bis Sonntag', () => {
    const weeks = monthWeeks('2026-12-15');
    expect(weeks).toHaveLength(5);
    expect(weeks[0][0]).toBe('2026-11-30');
    expect(weeks[4][6]).toBe('2027-01-03');
    expect(monthWeeks('2027-02-10')).toHaveLength(4); // Februar 2027 beginnt am Montag
    expect(monthStart('2026-12-31', 1)).toBe('2027-01-01');
  });
});

describe('Trainingsphasen', () => {
  let db: AppDb;
  const goal = (d: string) => resolveDay(db, d).targets.energyKcal;
  const save = (p: Partial<TrainingPhase> = {}) => savePhase(db, { ...PHASE, ...p }, 1, MON);

  beforeEach(async () => {
    const SQL = await initSqlJs();
    const d = drizzle(new SQL.Database(), { schema });
    migrate(d, { migrationsFolder: './drizzle' });
    db = d as unknown as AppDb;
    seedDefaults(db);
    setWeight(db, '2026-12-01', 80);
  });

  it('passt das Ziel täglich an Anzahl, Dauer und Intensität an', () => {
    save();
    expect(goal(MON)).toBe(2200 + kcal(climb, gym));
    expect(goal(TUE)).toBe(2200 + kcal(gym));
    // Freitag: Wochenplan sähe „1× Training“ vor, in der Phase ist Ruhetag
    expect(goal(FRI)).toBe(2200);
    expect(resolveDay(db, MON).source).toBe('plan');
    // vor und nach der Phase gilt der Wochenplan (Mo = 1× Training)
    expect(goal('2026-12-14')).toBe(2700);
    expect(goal('2027-01-18')).toBe(2700);
  });

  it('friert das geplante Training beim ersten Eintrag ein und behält eigene Anpassungen', () => {
    save();
    setDayEnergyDelta(db, MON, 200);
    const before = goal(MON);
    expect(before).toBe(2200 + kcal(climb, gym) + 200);
    ensureDaySnapshot(db, MON);
    expect(goal(MON)).toBe(before);
    expect(getDayTraining(db, MON)?.sessions).toHaveLength(2);
    setDayEnergyDelta(db, MON, 100);
    expect(goal(MON)).toBe(before - 100);
  });

  it('rechnet heute und später neu, lässt Vergangenes und eigene Auswahl aber stehen', () => {
    const id = save();
    ensureDaySnapshot(db, MON);
    ensureDaySnapshot(db, TUE);
    setDayTraining(db, '2026-12-28', { label: 'x', source: 'manual', sessions: estimateDay([climb], 80).sessions });
    savePhase(db, { ...PHASE, id, plan: { 1: [gym], 2: [climb] } }, 2, TUE);
    expect(goal(MON)).toBe(2200 + kcal(climb, gym));
    expect(goal(TUE)).toBe(2200 + kcal(climb));
    expect(goal('2026-12-28')).toBe(2200 + kcal(climb));
    expect(goal('2027-01-04')).toBe(2200 + kcal(gym));
    expect(listPhases(db)).toHaveLength(1);

    deletePhase(db, id, 3, TUE);
    expect(goal(TUE)).toBe(2200);
    expect(goal('2027-01-04')).toBe(2700);
  });

  it('neue Phase gilt auch für heute, wenn schon etwas eingetragen ist', () => {
    ensureDaySnapshot(db, MON);
    expect(goal(MON)).toBe(2700);
    save();
    expect(goal(MON)).toBe(2200 + kcal(climb, gym));
  });

  it('einzelne Tage lassen sich abweichend festlegen und zurücksetzen', () => {
    save();
    clearDayTraining(db, MON);
    expect(goal(MON)).toBe(2200);
    resetDay(db, MON);
    expect(goal(MON)).toBe(2200 + kcal(climb, gym));
    ensureDaySnapshot(db, MON);
    const twice = listProfiles(db).find((p) => p.name.startsWith('2×'))!;
    setDayProfile(db, MON, twice.id);
    expect(goal(MON)).toBe(3200);
  });

  it('prüft Name, Zeitraum und Überschneidungen', () => {
    const id = save();
    const all = listPhases(db);
    expect(validatePhase({ ...PHASE, id }, all)).toBeNull();
    expect(validatePhase({ ...PHASE, name: ' ' }, [])).toMatch(/Namen/);
    expect(validatePhase({ ...PHASE, endDate: '2026-12-20' }, [])).toMatch(/Ende/);
    expect(() => save({ startDate: '2027-01-17', endDate: '2027-02-01' })).toThrow(/Aufbau/);
    save({ startDate: '2027-01-18', endDate: '2027-02-01' });
  });

  it('fasst Wochen zusammen', () => {
    expect(phaseWeek(PHASE, '2026-12-28')).toEqual({ week: 2, weeks: 4 });
    expect(weekSummary(PHASE.plan, 80, {})).toEqual({
      count: 3,
      minutes: 240,
      kcalPerDay: Math.round(kcal(climb, gym, gym) / 7),
    });
  });
});
