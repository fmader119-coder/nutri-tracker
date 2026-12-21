import { Encoder, Profile } from '@garmin/fitsdk';
import { drizzle } from 'drizzle-orm/sql-js';
import { migrate } from 'drizzle-orm/sql-js/migrator';
import initSqlJs from 'sql.js';
import { beforeEach, describe, expect, it } from 'vitest';

import { clearDayTraining, getDayTraining, resolveDay, setDayTraining } from '@/data/day-plans';
import { getLocal, setLocal } from '@/data/local';
import { seedDefaults } from '@/data/seed';
import { addFitTraining, listTemplates, seedTemplates, trainingRates, trainingsQuery } from '@/data/trainings';
import { setWeight, setWeights, weightsQuery } from '@/data/weights';
import type { AppDb } from '@/db/types';
import * as schema from '@/db/schema';
import { mapSport, parseFit } from '@/domain/fit';
import {
  edwardsTrimp,
  estimateDay,
  metNetKcal,
  personalRates,
  watchNet,
  zoneSeconds,
  type PlannedSession,
} from '@/domain/training';
import { addDays } from '@/domain/dates';
import { parseWeightText } from '@/domain/weight-import';

describe('Energieschätzung', () => {
  it('rechnet Netto-kcal aus MET: (3,9 − 1) × 70 kg × 1,5 h', () => {
    expect(metNetKcal('bouldering', 'high', 90, 70)).toBeCloseTo(304.5);
  });

  it('kürzt Uhrwerte beim Klettern (Haltearbeit treibt den Puls), bei anderen Sportarten nicht', () => {
    expect(watchNet(720, 5400, 80, 'climbing')).toBe(420); // (720 − 120) × 0,7
    expect(watchNet(720, 5400, 80, 'strength')).toBe(600);
  });

  it('nutzt eigene kcal/min aus der Historie, sonst MET', () => {
    const rates = personalRates([
      { sport: 'climbing', durationS: 3600, kcalNet: 420 },
      { sport: 'climbing', durationS: 7200, kcalNet: 960 },
      { sport: 'climbing', durationS: 5400, kcalNet: 540 },
      { sport: 'strength', durationS: 300, kcalNet: 100 }, // zu kurz, ignoriert
    ]);
    expect(rates.climbing).toBeCloseTo(7); // Median aus 7, 8, 6,67
    expect(rates.strength).toBeUndefined();

    const sessions: PlannedSession[] = [
      { sport: 'climbing', slot: 'morning', minutes: 120, intensity: 'moderate' },
      { sport: 'strength', slot: 'afternoon', minutes: 60, intensity: 'moderate' },
    ];
    const day = estimateDay(sessions, 80, rates);
    expect(day.sessions.map((s) => [s.basis, s.kcal])).toEqual([
      ['history', 840],
      ['met', 320], // (5 − 1) × 80 × 1
    ]);
    expect(day.totalKcal).toBe(1160);
  });
});

describe('Herzfrequenz', () => {
  it('summiert Zeit je Zone und berechnet Edwards-TRIMP', () => {
    const pts = Array.from({ length: 121 }, (_, i) => ({ t: i * 10, hr: i < 60 ? 120 : 170 }));
    const zones = zoneSeconds(pts, 190); // 120/190 = 63 % → Z2, 170/190 = 89 % → Z4
    expect(zones).toEqual([0, 600, 0, 600, 0]);
    expect(edwardsTrimp(zones)).toBe(60); // 10 min × 2 + 10 min × 4
  });
});

describe('Gewicht aus dem Kurzbefehl', () => {
  it.each([
    '2026-12-18T07:10:00+01:00;81,4 kg',
    '2026-12-18T07:10:00+05:30;81,4',
    '2026-12-18T07:10:00Z;81.4',
    '18.12.2026, 07:10;81,4 kg',
    '18. Dez. 2026 um 07:10;81,4 kg',
    '18. Dezember 2026 um 07:10:00 MEZ;81,40 kg',
    '2026-12-18;81,4000015258789',
  ])('liest „%s“', (line) => {
    expect(parseWeightText(line)).toEqual([{ date: '2026-12-18', weightKg: 81.4 }]);
  });

  it('übernimmt lange Verläufe auf einmal', async () => {
    const SQL = await initSqlJs();
    const db = drizzle(new SQL.Database(), { schema });
    migrate(db, { migrationsFolder: 'drizzle' });
    const lines = Array.from(
      { length: 1500 },
      (_, i) => `${addDays('2022-01-01', i)}T07:00:00+01:00;${70 + (i % 9) / 10} kg`,
    );
    setWeights(db, parseWeightText(lines.join('\n')));
    expect(weightsQuery(db).all()).toHaveLength(1500);
  });
});

describe('Sportart aus FIT', () => {
  it.each([
    [['training', 'strengthTraining'], 'strength'],
    [['rockClimbing', 'bouldering'], 'bouldering'],
    [['training', 'indoorClimbing'], 'climbing'],
    [['generic', undefined, 'Klettern'], 'climbing'],
    [['running', 'trail'], 'running'],
    [['cycling', 'mountain'], 'cycling'],
    [['hiking'], 'hiking'],
    [['swimming'], 'other'],
  ] as const)('%j → %s', (names, sport) => {
    expect(mapSport(...names)).toBe(sport);
  });
});

/** Erzeugt eine kleine FIT-Aktivität (30 min, HF 110 → 165) wie von einer Uhr mit Brustgurt. */
function makeFit(start = new Date('2026-12-18T08:00:00Z')) {
  const enc = new Encoder();
  // Die SDK-Typen kennen nur das Basis-Mesg; Felder wie im README des SDK
  const m = (fields: object) => fields as never;
  enc.onMesg(
    Profile.MesgNum.FILE_ID,
    m({
      manufacturer: 'suunto',
      product: 1,
      timeCreated: start,
      type: 'activity',
    }),
  );
  for (let i = 0; i <= 180; i++) {
    enc.onMesg(
      Profile.MesgNum.RECORD,
      m({
        timestamp: new Date(start.getTime() + i * 10_000),
        heartRate: i < 90 ? 110 : 165,
      }),
    );
  }
  enc.onMesg(
    Profile.MesgNum.SESSION,
    m({
      timestamp: new Date(start.getTime() + 1_800_000),
      startTime: start,
      sport: 'training',
      subSport: 'strengthTraining',
      totalElapsedTime: 1800,
      totalTimerTime: 1800,
      totalCalories: 300,
      avgHeartRate: 138,
      maxHeartRate: 165,
    }),
  );
  return enc.close();
}

describe('FIT-Datei', () => {
  it('liest Sportart, Dauer, Energie und HF-Zonen', () => {
    const fit = parseFit(makeFit(), { weightKg: 80, maxHr: 190 });
    expect(fit).toMatchObject({
      sport: 'strength',
      durationS: 1800,
      kcalTotal: 300,
      kcalNet: 260, // 300 − 80 kg × 0,5 h
      avgHr: 138,
      maxHr: 165,
      zoneMaxHr: 190,
      device: 'suunto',
    });
    expect(fit.startedAt).toBe(Date.parse('2026-12-18T08:00:00Z'));
    expect(fit.zones).toEqual([900, 0, 0, 900, 0]); // 110/190 = 58 % → Z1, 165/190 = 87 % → Z4
    expect(fit.trimp).toBe(75);
    expect(fit.hrSeries.length).toBe(181);
  });

  it('lehnt andere Dateien ab', () => {
    expect(() => parseFit(new TextEncoder().encode('kein fit'))).toThrow(/FIT/);
  });
});

describe('Gewichtsimport (Kurzbefehl-Text)', () => {
  it('liest verschiedene Formate und nimmt den spätesten Wert pro Tag', () => {
    const text = [
      '2026-12-17;81,4',
      '18.12.2026 07:10;81.2 kg',
      '18.12.2026 21:40;81.9 kg',
      '19. Dez. 2026 um 06:55 – 80,8 kg',
      'Kopfzeile ohne Werte',
      '20.12.26;12', // unrealistisch
    ].join('\n');
    expect(parseWeightText(text)).toEqual([
      { date: '2026-12-17', weightKg: 81.4 },
      { date: '2026-12-18', weightKg: 81.9 },
      { date: '2026-12-19', weightKg: 80.8 },
    ]);
  });
});

describe('Trainingstage & gespeicherte Trainings', () => {
  let db: AppDb;
  const DAY = '2026-12-15'; // Dienstag = Ruhetag im Wochenplan

  beforeEach(async () => {
    const SQL = await initSqlJs();
    const d = drizzle(new SQL.Database(), { schema });
    migrate(d, { migrationsFolder: 'drizzle' });
    db = d;
    seedDefaults(db, 1_000);
    seedTemplates(db, 1_000);
    setWeight(db, '2026-12-01', 80, 1_000);
  });

  it('legt die Vorlagen einmalig an', () => {
    seedTemplates(db);
    expect(listTemplates(db).map((t) => t.name)).toContain('Klettern vormittags + Kraft nachmittags');
    expect(listTemplates(db)).toHaveLength(5);
  });

  it('geplantes Training ändert das Ziel nicht, nur die Basis (Ruhetag)', () => {
    const base = resolveDay(db, DAY).targets.energyKcal;
    const tpl = listTemplates(db)[0];
    const est = estimateDay(tpl.sessions, 80);
    setDayTraining(db, DAY, { label: tpl.name, templateId: tpl.id, source: 'template', sessions: est.sessions });
    const day = resolveDay(db, DAY);
    expect(day.profileName).toBe('Ruhetag');
    expect(day.energyDeltaKcal).toBe(0);
    expect(day.targets.energyKcal).toBe(base);
    expect(getDayTraining(db, DAY)?.label).toBe(tpl.name);

    clearDayTraining(db, DAY);
    expect(getDayTraining(db, DAY)?.sessions).toEqual([]);
  });

  it('speichert FIT-Trainings, erkennt Duplikate und lernt kcal/min', () => {
    const fit = parseFit(makeFit(), { weightKg: 80 });
    expect(addFitTraining(db, fit).duplicate).toBe(false);
    expect(addFitTraining(db, fit).duplicate).toBe(true);
    const rows = trainingsQuery(db, 'strength').all();
    expect(rows).toHaveLength(1);
    expect(rows[0].date).toMatch(/^2026-12-1[89]$/);
    expect(trainingRates(db).strength).toBeCloseTo(260 / 30);
  });

  it('speichert den API-Schlüssel nur lokal', () => {
    setLocal(db, 'anthropicApiKey', 'sk-test');
    expect(getLocal(db, 'anthropicApiKey')).toBe('sk-test');
    setLocal(db, 'anthropicApiKey', null);
    expect(getLocal(db, 'anthropicApiKey')).toBeNull();
  });
});
