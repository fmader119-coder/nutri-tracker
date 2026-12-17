import { describe, expect, it } from 'vitest';

import { addDays, isoWeekday } from '@/domain/dates';
import {
  applyEnergyDelta,
  createSnapshot,
  previewWeek,
  resolveDayTargets,
  type GoalProfile,
} from '@/domain/day-plan';

const rest: GoalProfile = {
  id: 'rest',
  name: 'Ruhetag',
  emoji: '🛋️',
  sortOrder: 0,
  spec: { energyKcal: 2200, protein: { mode: 'grams', value: 150 }, fat: { mode: 'grams', value: 70 }, carbs: { mode: 'remainder' } },
};
const once: GoalProfile = { ...rest, id: 'once', name: '1× Training', sortOrder: 1, spec: { ...rest.spec, energyKcal: 2700 } };
const twice: GoalProfile = { ...rest, id: 'twice', name: '2× Training', sortOrder: 2, spec: { ...rest.spec, energyKcal: 3200 } };
const profiles = [rest, once, twice];

// 2026-12-14 ist ein Montag
const MONDAY = '2026-12-14';

describe('Datumslogik', () => {
  it('liefert ISO-Wochentage', () => {
    expect(isoWeekday(MONDAY)).toBe(1);
    expect(isoWeekday(addDays(MONDAY, 6))).toBe(7);
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2027-03-28', 1)).toBe('2027-03-29'); // Sommerzeitumstellung egal
  });
});

describe('resolveDayTargets', () => {
  const base = { profiles, schedule: { 1: 'once', 3: 'once', 5: 'once' } as const, defaultProfileId: 'rest' };

  it('nutzt Wochenplan, sonst Standardprofil', () => {
    expect(resolveDayTargets({ ...base, date: MONDAY })).toMatchObject({ source: 'schedule', profileId: 'once' });
    expect(resolveDayTargets({ ...base, date: addDays(MONDAY, 1) })).toMatchObject({ source: 'default', profileId: 'rest' });
  });

  it('explizite Tageswahl schlägt Wochenplan', () => {
    const t = resolveDayTargets({
      ...base,
      date: MONDAY,
      dayPlan: { date: MONDAY, profileId: 'twice', snapshot: null, energyDeltaKcal: 0 },
    });
    expect(t).toMatchObject({ source: 'day', profileName: '2× Training' });
    expect(t.targets.energyKcal).toBe(3200);
  });

  it('Snapshot hält vergangene Tage stabil, auch wenn das Profil geändert wird', () => {
    const snapshot = createSnapshot(once, 80, 0);
    const edited = profiles.map((p) => (p.id === 'once' ? { ...p, spec: { ...p.spec, energyKcal: 9999 } } : p));
    const t = resolveDayTargets({
      ...base,
      profiles: edited,
      date: MONDAY,
      dayPlan: { date: MONDAY, profileId: 'once', snapshot, energyDeltaKcal: 0 },
    });
    expect(t.source).toBe('snapshot');
    expect(t.targets.energyKcal).toBe(2700);
  });

  it('kcal-Anpassung landet beim Rest-Makro (Kohlenhydrate)', () => {
    const t = resolveDayTargets({
      ...base,
      date: MONDAY,
      dayPlan: { date: MONDAY, profileId: null, snapshot: null, energyDeltaKcal: 400 },
    });
    expect(t.targets.energyKcal).toBe(3100);
    expect(t.targets.carbs).toBe(Math.round((3100 - 150 * 4 - 70 * 9) / 4));
    expect(t.targets.protein).toBe(150);
  });

  it('kcal-Anpassung bei reinen Gramm-Zielen wandert in die Kohlenhydrate', () => {
    const spec = applyEnergyDelta(
      { energyKcal: 2000, protein: { mode: 'grams', value: 150 }, carbs: { mode: 'grams', value: 200 }, fat: { mode: 'grams', value: 60 } },
      200,
    );
    expect(spec).toMatchObject({ energyKcal: 2200, carbs: { mode: 'grams', value: 250 } });
  });

  it('ignoriert archivierte Profile im Wochenplan und fällt zurück', () => {
    const archived = profiles.map((p) => (p.id === 'once' ? { ...p, archivedAt: 1 } : p));
    expect(resolveDayTargets({ ...base, profiles: archived, date: MONDAY }).profileId).toBe('rest');
  });

  it('funktioniert ganz ohne Profile (Fallback)', () => {
    const t = resolveDayTargets({ date: MONDAY, profiles: [], schedule: {} });
    expect(t.source).toBe('fallback');
    expect(t.targets.energyKcal).toBe(2000);
  });

  it('Wochenvorschau', () => {
    const week = previewWeek(MONDAY, 7, { ...base, dayPlans: new Map() });
    expect(week.map((d) => d.profileId)).toEqual(['once', 'rest', 'once', 'rest', 'once', 'rest', 'rest']);
  });
});
