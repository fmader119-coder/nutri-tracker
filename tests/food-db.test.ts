import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { normalizeBarcode } from '../src/domain/barcode';
import {
  basicToFood,
  FOOD_CATEGORIES,
  indexBasic,
  indexProduct,
  productToFood,
  searchIndex,
  type BasicRow,
  type ProductRow,
} from '../src/domain/food-db';

const read = <T>(f: string) => JSON.parse(readFileSync(`public/fooddb/${f}`, 'utf8')) as T;
const basics = read<{ staples: number; foods: BasicRow[] }>('basics.json');
const popular = read<ProductRow[]>('popular.json');
const meta = read<{ shards: number; products: number }>('meta.json');
const items = basics.foods.map((r, i) => indexBasic(r, i, basics.staples));
const find = (q: string) => searchIndex(items, q, 10).map((r) => r[1]);

describe('mitgelieferte Lebensmittel-Datenbank', () => {
  it('ist groß genug und passt zum Zugriffscode', () => {
    expect(basics.foods.length).toBeGreaterThan(7000);
    expect(meta.products).toBeGreaterThan(400_000);
    expect(popular.length).toBe(50_000);
    expect(readFileSync('src/data/food-db.ts', 'utf8')).toContain(`const SHARDS = ${meta.shards};`);
  });

  it('hat plausible Werte und eine Kategorie für jedes Lebensmittel', () => {
    const groups = FOOD_CATEGORIES.map((c) => c.groups).join('');
    for (const [code, name, cat, , kcal, p, c, f] of basics.foods) {
      expect(groups, `${code} ${name}`).toContain(cat);
      expect(kcal, name).toBeGreaterThanOrEqual(0);
      expect(kcal, name).toBeLessThanOrEqual(905);
      expect((p ?? 0) + (c ?? 0) + (f ?? 0), name).toBeLessThanOrEqual(106);
    }
  });

  it('findet Grundnahrungsmittel zuerst, auch mit österreichischen Namen', () => {
    expect(find('banane')[0]).toBe('Banane');
    expect(find('reis')[0]).toMatch(/^Reis /);
    expect(find('ei')[0]).toMatch(/^Ei /);
    expect(find('erdäpfel')[0]).toMatch(/Erdäpfel/);
    expect(find('topfen')[0]).toMatch(/Topfen/i);
    expect(find('faschiertes')[0]).toMatch(/faschiertes/i);
    expect(find('haferflocken')[0]).toBe('Haferflocken');
    expect(find('gibtsnichtxyz')).toEqual([]);
  });

  it('jeder Barcode liegt normalisiert im richtigen Teilstück', () => {
    for (const n of [0, 7, 511]) {
      const rows = read<ProductRow[]>(`b/${n}.json`);
      expect(rows.length).toBeGreaterThan(500);
      for (const [code] of rows) {
        expect(Number(code) % meta.shards).toBe(n);
        expect(normalizeBarcode(code)).toEqual({ ok: true, code });
      }
    }
  });

  it('wandelt Zeilen in Lebensmittel um; fehlende Werte bleiben unbekannt', () => {
    const apple = basicToFood(basics.foods[0]);
    expect(apple).toMatchObject({ source: 'bls', name: 'Apfel', barcode: null, baseUnit: 'g', completeness: 1 });
    expect(apple.servings.length).toBeGreaterThan(0);
    const p = productToFood([
      '4012345678901',
      'Limo',
      null,
      1,
      40,
      null,
      10,
      0,
      null,
      null,
      null,
      null,
      250,
      '1 Glas',
      1000,
    ]);
    expect(p).toMatchObject({ source: 'off', barcode: '4012345678901', baseUnit: 'ml', nutriScore: null });
    expect(p.per100).toEqual({ energyKcal: 40, carbs: 10, fat: 0 });
    expect(p.servings.map((s) => [s.label, s.amount])).toEqual([
      ['1 Glas', 250],
      ['Packung (1000 ml)', 1000],
    ]);
  });

  it('sucht in 50.000 Produkten schnell genug fürs Tippen', () => {
    const idx = popular.map(indexProduct);
    const t = performance.now();
    const hits = searchIndex(idx, 'milka schoko', 20);
    expect(performance.now() - t).toBeLessThan(150);
    expect(hits.length).toBeGreaterThan(3);
  });
});
