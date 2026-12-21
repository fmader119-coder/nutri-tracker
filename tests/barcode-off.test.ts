import { describe, expect, it } from 'vitest';

import { expandUpcE, normalizeBarcode } from '@/domain/barcode';
import { nutrientsForPortion, summarizeDay } from '@/domain/diary';
import { resolveGoalSpec } from '@/domain/goals';
import { uuidv7 } from '@/domain/ids';
import { mapOffProduct } from '@/domain/openfoodfacts';

describe('Barcode', () => {
  it('akzeptiert gültige EAN-13/EAN-8 und normalisiert UPC-A', () => {
    expect(normalizeBarcode('4006381333931')).toEqual({ ok: true, code: '4006381333931' });
    expect(normalizeBarcode('9638 5074')).toEqual({ ok: true, code: '96385074' });
    expect(normalizeBarcode('036000291452')).toEqual({ ok: true, code: '0036000291452' });
    expect(normalizeBarcode('00036000291452')).toEqual({ ok: true, code: '0036000291452' });
  });

  it('expandiert UPC-E', () => {
    expect(expandUpcE('04252614')).toBe('042100005264');
    expect(normalizeBarcode('04252614', 'upc_e')).toEqual({ ok: true, code: '0042100005264' });
  });

  it('lehnt falsche Prüfziffern und Formate ab', () => {
    expect(normalizeBarcode('4006381333932')).toEqual({ ok: false, reason: 'checksum' });
    expect(normalizeBarcode('abc')).toEqual({ ok: false, reason: 'format' });
    expect(normalizeBarcode('12345')).toEqual({ ok: false, reason: 'format' });
  });
});

describe('Open Food Facts Mapping', () => {
  const offProduct = {
    code: '4006381333931',
    product_name: 'Fruit Yoghurt',
    product_name_de: 'Fruchtjoghurt Erdbeere',
    brands: 'Beispielmolkerei, Andere Marke',
    quantity: '500 g',
    product_quantity: '500',
    serving_size: '1 Becher (150 g)',
    serving_quantity: 150,
    nutriments: {
      'energy-kcal_100g': 98,
      proteins_100g: 3.4,
      carbohydrates_100g: 13.1,
      sugars_100g: 12.5,
      fat_100g: 3.2,
      'saturated-fat_100g': 2.1,
      calcium_100g: 0.12, // OFF: Gramm
      'vitamin-d_100g': 0.0000012, // OFF: Gramm
    },
    nutriscore_grade: 'c',
    last_modified_t: 1_700_000_000,
  };

  it('mappt Name, Marke, Portionen und rechnet Einheiten um', () => {
    const food = mapOffProduct(offProduct)!;
    expect(food).toMatchObject({
      barcode: '4006381333931',
      name: 'Fruchtjoghurt Erdbeere',
      brand: 'Beispielmolkerei',
      baseUnit: 'g',
      nutriScore: 'c',
      completeness: 1,
    });
    expect(food.per100.calcium).toBeCloseTo(120); // mg
    expect(food.per100.vitaminD).toBeCloseTo(1.2); // µg
    expect(food.servings).toEqual([
      { id: 'serving', label: '1 Becher (150 g)', amount: 150 },
      { id: 'package', label: 'Packung (500 g)', amount: 500 },
    ]);
  });

  it('nutzt kJ, wenn kcal fehlen, und verwirft Produkte ohne Energie', () => {
    const kjOnly = mapOffProduct({ ...offProduct, nutriments: { energy_100g: 418.4 } })!;
    expect(kjOnly.per100.energyKcal).toBeCloseTo(100);
    expect(mapOffProduct({ ...offProduct, nutriments: {} })).toBeNull();
  });

  it('erkennt Getränke (ml)', () => {
    expect(mapOffProduct({ ...offProduct, quantity: '1,5 l', product_quantity_unit: undefined })!.baseUnit).toBe('ml');
  });
});

describe('Portionen & Tagessumme', () => {
  const food = mapOffProduct({
    code: '4006381333931',
    product_name: 'Haferflocken',
    serving_quantity: 40,
    serving_size: '40 g',
    nutriments: { 'energy-kcal_100g': 370, proteins_100g: 13.5, carbohydrates_100g: 58.7, fat_100g: 7, fiber_100g: 10 },
  })!;

  it('rechnet Gramm und Portionen um', () => {
    expect(nutrientsForPortion(food, { unit: 'base', amount: 50 }).energyKcal).toBeCloseTo(185);
    expect(nutrientsForPortion(food, { unit: 'serving', servingId: 'serving', count: 2 }).protein).toBeCloseTo(10.8);
  });

  it('fasst einen Tag zusammen', () => {
    const targets = resolveGoalSpec({
      energyKcal: 2000,
      protein: { mode: 'grams', value: 150 },
      fat: { mode: 'grams', value: 60 },
      carbs: { mode: 'remainder' },
      fiberG: 30,
    });
    const s = summarizeDay(
      [
        { meal: 'breakfast', nutrients: nutrientsForPortion(food, { unit: 'base', amount: 100 }) },
        { meal: 'snack', nutrients: { energyKcal: 200, protein: 20 } },
      ],
      targets,
    );
    expect(s.energy).toMatchObject({ consumed: 570, target: 2000, remaining: 1430 });
    expect(s.byMeal.snack.energy).toMatchObject({ consumed: 200, target: 200 }); // Snacks: 10 % von 2000
    expect(s.byMeal.breakfast.energy.target + s.byMeal.lunch.energy.target + s.byMeal.dinner.energy.target).toBeCloseTo(1800);
    expect(s.coverage.fiber).toBe(1); // nur 1 von 2 Einträgen kennt Ballaststoffe
    expect(s.fiber?.consumed).toBe(10);
  });
});

describe('uuidv7', () => {
  it('ist zeitlich sortierbar und RFC-konform', () => {
    const a = uuidv7(1_000);
    const b = uuidv7(2_000);
    expect(a < b).toBe(true);
    expect(a).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });
});
