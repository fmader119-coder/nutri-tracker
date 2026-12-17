import { drizzle } from 'drizzle-orm/sql-js';
import { migrate } from 'drizzle-orm/sql-js/migrator';
import initSqlJs from 'sql.js';
import { beforeEach, describe, expect, it } from 'vitest';

import { addFoodEntry, addQuickEntry, deleteEntry, entriesForDateQuery } from '@/data/diary';
import { getDayPlan, resetDay, resolveDay, setDayEnergyDelta, setDayProfile } from '@/data/day-plans';
import { findFoodByBarcode, searchLocalFoods, upsertOffFood } from '@/data/foods';
import { archiveProfile, listProfiles, updateProfile } from '@/data/profiles';
import { seedDefaults } from '@/data/seed';
import { setWeight } from '@/data/weights';
import type { AppDb } from '@/db/types';
import * as schema from '@/db/schema';
import { mapOffProduct } from '@/domain/openfoodfacts';

const MONDAY = '2026-12-14';
const TUESDAY = '2026-12-15';

let db: AppDb;

beforeEach(async () => {
  const SQL = await initSqlJs();
  const sqlite = new SQL.Database();
  const d = drizzle(sqlite, { schema });
  migrate(d, { migrationsFolder: 'drizzle' }); // echte Migrationsdateien
  db = d;
  seedDefaults(db, 1_000);
  setWeight(db, '2026-12-01', 80, 1_000);
});

const profileId = (name: string) => listProfiles(db).find((p) => p.name === name)!.id;

describe('Seed & Wochenplan', () => {
  it('legt drei Profile an und ist idempotent', () => {
    seedDefaults(db);
    expect(listProfiles(db).map((p) => p.name)).toEqual(['Ruhetag', '1× Training', '2× Training']);
  });

  it('löst Montag über den Wochenplan auf (1× Training, 2 g/kg Protein)', () => {
    const t = resolveDay(db, MONDAY);
    expect(t).toMatchObject({ source: 'schedule', profileName: '1× Training' });
    expect(t.targets.protein).toBe(160);
    expect(resolveDay(db, TUESDAY).profileName).toBe('Ruhetag');
  });
});

describe('Tagesprofil wechseln', () => {
  it('setzt ein Profil für einen Tag, friert es ein und kann zurückgesetzt werden', () => {
    setDayProfile(db, TUESDAY, profileId('2× Training'));
    expect(resolveDay(db, TUESDAY)).toMatchObject({ source: 'snapshot', profileName: '2× Training' });
    expect(resolveDay(db, TUESDAY).targets.energyKcal).toBe(3200);

    resetDay(db, TUESDAY);
    expect(resolveDay(db, TUESDAY).profileName).toBe('Ruhetag');
  });

  it('kcal-Anpassung nur für diesen Tag', () => {
    setDayEnergyDelta(db, TUESDAY, 300);
    const t = resolveDay(db, TUESDAY);
    expect(t.targets.energyKcal).toBe(2500);
    expect(t.source).toBe('schedule'); // Di = Ruhetag laut Wochenplan
    expect(resolveDay(db, MONDAY).energyDeltaKcal).toBe(0);
  });
});

describe('Tagebuch', () => {
  it('friert die Ziele beim ersten Eintrag ein – spätere Profiländerung betrifft den Tag nicht', () => {
    addQuickEntry(db, { date: MONDAY, meal: 'breakfast', name: 'Kaffee', energyKcal: 30 }, 2_000);
    expect(getDayPlan(db, MONDAY)?.snapshot?.profileName).toBe('1× Training');

    const id = profileId('1× Training');
    const p = listProfiles(db).find((x) => x.id === id)!;
    updateProfile(db, id, { ...p, spec: { ...p.spec, energyKcal: 5000 } });

    expect(resolveDay(db, MONDAY).targets.energyKcal).toBe(2700); // eingefroren
    expect(resolveDay(db, '2026-12-21').targets.energyKcal).toBe(5000); // nächster Montag: neu
  });

  it('Quick-Add berechnet kcal aus Makros; Löschen ist ein Soft-Delete', () => {
    const id = addQuickEntry(db, { date: MONDAY, meal: 'snack', protein: 20, carbs: 10, fat: 5 });
    let rows = entriesForDateQuery(db, MONDAY).all();
    expect(rows[0].nutrients.energyKcal).toBe(165);
    deleteEntry(db, id);
    rows = entriesForDateQuery(db, MONDAY).all();
    expect(rows).toHaveLength(0);
  });

  it('übernimmt OFF-Produkte in den Cache und loggt Portionen', () => {
    const mapped = mapOffProduct({
      code: '036000291452',
      product_name_de: 'Müsli Riegel',
      brands: 'Beispiel',
      serving_quantity: 25,
      serving_size: '1 Riegel (25 g)',
      nutriments: { 'energy-kcal_100g': 400, proteins_100g: 8, carbohydrates_100g: 60, fat_100g: 14 },
    })!;
    upsertOffFood(db, mapped);
    const again = upsertOffFood(db, { ...mapped, name: 'Müsli-Riegel Schoko' }); // Update statt Duplikat
    expect(searchLocalFoods(db, 'musli schoko')).toHaveLength(1);

    const food = findFoodByBarcode(db, '036000291452')!;
    expect(food.id).toBe(again.id);
    addFoodEntry(db, { date: MONDAY, meal: 'snack', food, portion: { unit: 'serving', servingId: 'serving', count: 2 } });
    const [entry] = entriesForDateQuery(db, MONDAY).all();
    expect(entry).toMatchObject({ amount: 50, servingLabel: '1 Riegel (25 g)', servingCount: 2 });
    expect(entry.nutrients.energyKcal).toBe(200);
    expect(findFoodByBarcode(db, '036000291452')!.useCount).toBe(1);
  });

  it('archivierte Profile bleiben für eingefrorene Tage lesbar', () => {
    setDayProfile(db, TUESDAY, profileId('2× Training'));
    archiveProfile(db, profileId('2× Training'));
    expect(resolveDay(db, TUESDAY).profileName).toBe('2× Training');
  });
});
