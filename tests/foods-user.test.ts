import { drizzle } from 'drizzle-orm/sql-js';
import { migrate } from 'drizzle-orm/sql-js/migrator';
import initSqlJs from 'sql.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createUserFood, findFoodByBarcode, pickFoods, searchLocalFoods, upsertFood } from '@/data/foods';
import { addFoodEntry } from '@/data/diary';
import { fetchProductByBarcode, searchOff } from '@/data/off-api';
import type { AppDb } from '@/db/types';
import * as schema from '@/db/schema';
import { mapOffProduct } from '@/domain/openfoodfacts';

let db: AppDb;
beforeEach(async () => {
  const SQL = await initSqlJs();
  const d = drizzle(new SQL.Database(), { schema });
  migrate(d, { migrationsFolder: 'drizzle' });
  db = d;
});
afterEach(() => vi.unstubAllGlobals());

describe('Eigene Produkte', () => {
  it('legt ein Produkt mit Barcode an, das beim nächsten Scan gefunden wird', () => {
    const food = createUserFood(db, {
      name: 'Hofkäse',
      brand: 'Sennerei',
      barcode: '4012345678901',
      baseUnit: 'g',
      per100: { energyKcal: 360, protein: 26, carbs: 0.5, fat: 28 },
      servings: [{ id: 'serving', label: '1 Scheibe', amount: 25 }],
    });
    expect(findFoodByBarcode(db, '4012345678901')?.id).toBe(food.id);
    expect(searchLocalFoods(db, 'hofkase')[0].id).toBe(food.id);
  });

  it('bevorzugt das eigene Produkt vor dem Open-Food-Facts-Eintrag mit gleichem Barcode', () => {
    const off = mapOffProduct({
      code: '4012345678901',
      product_name: 'Käse',
      nutriments: { 'energy-kcal_100g': 300 },
    })!;
    upsertFood(db, off, 1);
    const mine = createUserFood(
      db,
      { name: 'Mein Käse', barcode: '4012345678901', baseUnit: 'g', per100: { energyKcal: 360 } },
      2,
    );
    expect(findFoodByBarcode(db, '4012345678901')?.id).toBe(mine.id);
  });

  it('prüft Barcode und Kalorien', () => {
    expect(() => createUserFood(db, { name: 'X', baseUnit: 'g', per100: {} })).toThrow(/Kalorien/);
    expect(() =>
      createUserFood(db, { name: 'X', barcode: '4012345678900', baseUnit: 'g', per100: { energyKcal: 1 } }),
    ).toThrow(/Barcode/);
  });

  it('listet zuletzt verwendete Lebensmittel', () => {
    const food = createUserFood(db, { name: 'Haferflocken', baseUnit: 'g', per100: { energyKcal: 370 } });
    const list = () => pickFoods(db, { meal: 'breakfast', sort: 'recent', today: '2026-12-19' });
    expect(list()).toHaveLength(0);
    addFoodEntry(db, { date: '2026-12-19', meal: 'breakfast', food, portion: { unit: 'base', amount: 60 } });
    expect(list().map((p) => p.food.name)).toEqual(['Haferflocken']);
  });
});

describe('Open Food Facts', () => {
  const respond = (body: unknown, status = 200) =>
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify(body), { status })),
    );

  it('findet ein Produkt per Barcode', async () => {
    respond({
      status: 1,
      product: { code: '4000417025005', product_name: 'Schokolade', nutriments: { 'energy-kcal_100g': 540 } },
    });
    const r = await fetchProductByBarcode('4000417025005');
    expect(r).toMatchObject({ status: 'found', food: { name: 'Schokolade', per100: { energyKcal: 540 } } });
  });

  it('meldet unbekannte und unvollständige Produkte', async () => {
    respond({ status: 0 }, 404);
    expect(await fetchProductByBarcode('4000417025005')).toEqual({ status: 'not_found' });
    respond({ status: 1, product: { code: '4000417025005', product_name: 'Ohne Werte', brands: 'Marke, Andere' } });
    expect(await fetchProductByBarcode('4000417025005')).toEqual({
      status: 'incomplete',
      name: 'Ohne Werte',
      brand: 'Marke',
    });
  });

  it('sucht nach Namen und filtert Produkte ohne kcal', async () => {
    respond({
      hits: [
        { code: '4000417025005', product_name: 'Skyr', brands: ['Arla'], nutriments: { 'energy-kcal_100g': 63 } },
        { code: '4000417025012', product_name: 'Ohne' },
      ],
    });
    const r = await searchOff('skyr');
    expect(r.map((f) => [f.name, f.brand])).toEqual([['Skyr', 'Arla']]);
  });

  it('meldet fehlende Verbindung verständlich', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Promise.reject(new TypeError('Failed to fetch'))),
    );
    await expect(fetchProductByBarcode('4000417025005')).rejects.toThrow(/offline/);
  });
});
