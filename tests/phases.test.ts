import { eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/sql-js';
import { migrate } from 'drizzle-orm/sql-js/migrator';
import initSqlJs from 'sql.js';
import { beforeEach, describe, expect, it } from 'vitest';

import {
  clearDayTraining,
  ensureDaySnapshot,
  getDayTraining,
  getPlannedTraining,
  releasePlannedKcal,
  resetDay,
  resolveDay,
  setDayEnergyDelta,
  setDayProfile,
  setDayTraining,
} from '@/data/day-plans';
import { deletePhase, listPhases, savePhase } from '@/data/phases';
import { listProfiles } from '@/data/profiles';
import { seedDefaults } from '@/data/seed';
import { applyAssessment, logTraining, recalcClimbing, removeTraining, type LogInput } from '@/data/training-log';
import { addFitTraining, getTraining, updateTraining } from '@/data/trainings';
import { setWeight } from '@/data/weights';
import type { AppDb } from '@/db/types';
import * as schema from '@/db/schema';
import { monthStart, monthWeeks } from '@/domain/dates';
import type { FitSummary } from '@/domain/fit';
import { phaseWeek, validatePhase, weekSummary, type TrainingPhase } from '@/domain/phases';
import { estimateDay, estimateLogged, matchSessions, metNetKcal, type PlannedSession } from '@/domain/training';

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

describe('Loggen', () => {
  it('rechnet RPE zwischen locker (2), mittel (5) und hart (8)', () => {
    const at = (rpe: number) => estimateLogged({ sport: 'climbing', minutes: 90, rpe }, 70).kcal;
    expect(at(2)).toBe(Math.round(metNetKcal('climbing', 'low', 90, 70)));
    expect(at(5)).toBe(Math.round(metNetKcal('climbing', 'moderate', 90, 70)));
    expect(at(8)).toBe(Math.round(metNetKcal('climbing', 'high', 90, 70)));
    for (let r = 1; r < 10; r++) expect(at(r + 1)).toBeGreaterThan(at(r));
  });

  it('ordnet Geloggtes dem Plan zu', () => {
    const a = { sport: 'strength' as const, planIndex: null };
    const b = { sport: 'bouldering' as const, planIndex: 0 };
    const c = { sport: 'running' as const, planIndex: null };
    expect(matchSessions([climb, gym], [a, b, c])).toEqual({ done: [b, a], extra: [c] });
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

  const log = (d: string, x: Partial<LogInput> = {}) =>
    logTraining(db, { date: d, sport: 'climbing', minutes: 90, rpe: 7, ...x });
  const net = (id: string) => getTraining(db, id)!.kcalNet!;

  it('zeigt den Plan, zählt aber erst geloggtes Training', () => {
    save();
    expect(getPlannedTraining(db, MON)?.sessions).toHaveLength(2);
    expect(goal(MON)).toBe(2200);
    expect(resolveDay(db, MON).source).toBe('plan');
    // vor und nach der Phase gilt der Wochenplan (Mo = 1× Training)
    expect(goal('2026-12-14')).toBe(2700);
    expect(goal('2027-01-18')).toBe(2700);

    const a = log(MON, { planIndex: 0 });
    expect(goal(MON)).toBe(2200 + net(a));
    const b = log(MON, { sport: 'strength', minutes: 60, rpe: 5, planIndex: 1 });
    expect(goal(MON)).toBe(2200 + net(a) + net(b));
    expect(goal(TUE)).toBe(2200);

    log(MON, { id: a, minutes: 45 });
    expect(net(a)).toBe(estimateLogged({ sport: 'climbing', minutes: 45, rpe: 7 }, 80).kcal);
    expect(goal(MON)).toBe(2200 + net(a) + net(b));
    removeTraining(db, a);
    removeTraining(db, b);
    expect(goal(MON)).toBe(2200);
  });

  it('verlangt eine gültige RPE und Dauer', () => {
    expect(() => log(MON, { rpe: 0 })).toThrow(/RPE/);
    expect(() => log(MON, { minutes: 0 })).toThrow(/Dauer/);
  });

  it('zählt außerhalb von Phasen nicht doppelt: Basis wird Ruhetag, nach dem Löschen wieder der Wochenplan', () => {
    ensureDaySnapshot(db, MON);
    expect(goal(MON)).toBe(2700);
    const id = log(MON);
    expect(goal(MON)).toBe(2200 + net(id));
    removeTraining(db, id);
    expect(goal(MON)).toBe(2700);
    // ohne eingefrorenen Tag genauso
    const other = log('2026-12-28');
    expect(goal('2026-12-28')).toBe(2200 + net(other));
  });

  it('behält eigene Anpassungen beim Einfrieren und Loggen', () => {
    save();
    setDayEnergyDelta(db, MON, 200);
    ensureDaySnapshot(db, MON);
    expect(goal(MON)).toBe(2400);
    expect(getDayTraining(db, MON)?.sessions).toHaveLength(2);
    const id = log(MON);
    expect(goal(MON)).toBe(2400 + net(id));
    setDayEnergyDelta(db, MON, 100);
    expect(goal(MON)).toBe(2300 + net(id));
  });

  it('Planänderungen wirken ab heute, eigene Auswahl und Vergangenes bleiben', () => {
    const id = save();
    ensureDaySnapshot(db, MON);
    ensureDaySnapshot(db, TUE);
    setDayTraining(db, '2026-12-28', { label: 'x', source: 'manual', sessions: estimateDay([climb], 80).sessions });
    savePhase(db, { ...PHASE, id, plan: { 1: [gym], 2: [climb] } }, 2, TUE);
    const sports = (d: string) => (getDayTraining(db, d) ?? getPlannedTraining(db, d))?.sessions.map((s) => s.sport);
    expect(sports(MON)).toEqual(['climbing', 'strength']);
    expect(sports(TUE)).toEqual(['climbing']);
    expect(sports('2026-12-28')).toEqual(['climbing']);
    expect(sports('2027-01-04')).toEqual(['strength']);
    const t = log(TUE);
    deletePhase(db, id, 3, TUE);
    expect(goal(TUE)).toBe(2200 + net(t));
    expect(goal('2027-01-04')).toBe(2700);
  });

  it('nimmt früher mitgezähltes Training ab heute heraus, Vergangenes bleibt', () => {
    const old = { label: 'Alt', source: 'plan' as const, sessions: estimateDay([climb], 80).sessions };
    for (const d of [MON, TUE]) {
      setDayTraining(db, d, old);
      db.update(schema.dayPlans)
        .set({ training: old, energyDeltaKcal: kcal(climb) + 100 })
        .where(eq(schema.dayPlans.date, d))
        .run();
    }
    releasePlannedKcal(db, TUE);
    releasePlannedKcal(db, TUE);
    expect(goal(MON)).toBe(2300 + kcal(climb));
    expect(goal(TUE)).toBe(2300);
    // nachträglich geloggt: nicht doppelt
    const id = log(MON);
    expect(goal(MON)).toBe(2300 + net(id));
  });

  it('einzelne Tage lassen sich abweichend festlegen und zurücksetzen', () => {
    save();
    clearDayTraining(db, MON);
    expect(getDayTraining(db, MON)?.sessions).toEqual([]);
    resetDay(db, MON);
    expect(getDayTraining(db, MON)).toBeNull();
    const twice = listProfiles(db).find((p) => p.name.startsWith('2×'))!;
    setDayProfile(db, MON, twice.id);
    expect(goal(MON)).toBe(3200);
    const id = log(MON);
    expect(goal(MON)).toBe(2200 + net(id));
  });

  it('FIT-Datei: Uhrwert, Verlauf übernehmen, Doppelte ablehnen, KI-Wert begrenzen', () => {
    const fit: FitSummary = {
      sport: 'climbing',
      sportRaw: 'x',
      startedAt: new Date(`${MON}T10:00:00`).getTime(),
      durationS: 5400,
      elapsedS: 5400,
      distanceM: null,
      ascentM: null,
      kcalTotal: 720,
      kcalNet: 600,
      avgHr: 120,
      maxHr: 160,
      zoneMaxHr: 185,
      zones: null,
      trimp: null,
      hrSeries: [],
      device: 'suunto',
    };
    const { id } = addFitTraining(db, fit);
    expect(goal(MON)).toBe(2700); // nur im Verlauf
    expect(log(MON, { fit, minutes: 10 })).toBe(id);
    expect(getTraining(db, id)).toMatchObject({ durationS: 5400, kcalNet: 420, kcalSource: 'watch', rpe: 7 });
    expect(goal(MON)).toBe(2620);
    expect(() => log(MON, { fit })).toThrow(/schon geloggt/);

    const answer = { headline: '', summary: '', highlights: [], nextTime: '', createdAt: 1 };
    applyAssessment(db, getTraining(db, id)!, { ...answer, kcalNet: 400 });
    expect(goal(MON)).toBe(2600);
    expect(getTraining(db, id)?.kcalSource).toBe('ai');
    applyAssessment(db, getTraining(db, id)!, { ...answer, kcalNet: 50 });
    expect(net(id)).toBe(260); // 70 % des kleineren Referenzwerts

    // Datei nachträglich an ein ohne Uhr geloggtes Training hängen
    const manual = log(TUE);
    log(TUE, { id: manual, fit: { ...fit, startedAt: fit.startedAt + 86_400_000 } });
    expect(net(manual)).toBe(420);
    expect(getTraining(db, manual)?.source).toBe('fit');

    // Andere Sportart: der Uhrwert zählt wieder voll
    updateTraining(db, manual, { sport: 'strength' });
    expect(net(manual)).toBe(600);
  });

  it('rechnet zu hoch gespeicherte Klettertrainings einmalig nach', () => {
    const old = log(MON, { minutes: 120 });
    const gymId = log(MON, { sport: 'strength', minutes: 60 });
    const right = net(old)!;
    const gymKcal = net(gymId);
    db.update(schema.trainings).set({ kcalNet: 1168 }).where(eq(schema.trainings.id, old)).run();
    recalcClimbing(db);
    expect(net(old)).toBe(right);
    expect(net(gymId)).toBe(gymKcal);
    // Danach nie wieder
    db.update(schema.trainings).set({ kcalNet: 1168 }).where(eq(schema.trainings.id, old)).run();
    recalcClimbing(db);
    expect(net(old)).toBe(1168);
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
