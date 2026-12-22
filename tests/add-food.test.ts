import { drizzle } from 'drizzle-orm/sql-js';
import { migrate } from 'drizzle-orm/sql-js/migrator';
import initSqlJs from 'sql.js';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { estimateFoodPhoto, type Ask, type LabelImage } from '@/ai/tasks';
import {
  addTo,
  countTemplateUse,
  earlierMeals,
  editRecipe,
  getDraft,
  listMealTemplates,
  removeFrom,
  saveMealTemplate,
  setDraft,
  startMealTemplate,
  startRecipe,
} from '@/data/collections';
import { addFoodEntry, entriesForDateQuery, quickItem } from '@/data/diary';
import { createUserFood, deleteFood, getFood, pickFoods, saveRecipe, searchLocalFoods } from '@/data/foods';
import * as schema from '@/db/schema';
import type { AppDb } from '@/db/types';
import { formatAmount, nutrientsForPortion, toItem, type Meal } from '@/domain/diary';

const D = '2026-12-22';
let db: AppDb;
beforeEach(async () => {
  const SQL = await initSqlJs();
  const d = drizzle(new SQL.Database(), { schema });
  migrate(d, { migrationsFolder: 'drizzle' });
  db = d;
});

const food = (name: string, kcal = 100, servings: { id: string; label: string; amount: number }[] = []) =>
  createUserFood(db, { name, baseUnit: 'g', per100: { energyKcal: kcal, protein: 10, carbs: 5, fat: 2 }, servings });
const target = (meal: Meal = 'breakfast', draft = false) => ({ date: D, meal, draft });
const entries = () => entriesForDateQuery(db, D).all();

describe('Häufig und Zuletzt', () => {
  const pick = (meal: Meal, sort: 'frequent' | 'recent' | 'own') =>
    pickFoods(db, { meal, sort, today: D }).map((p) => p.food.name);

  it('stellt nach vorne, was in dieser Mahlzeit oft gegessen wird', () => {
    const [oats, rice, milk] = [food('Hafer'), food('Reis'), food('Milch')];
    const eat = (f: typeof oats, meal: Meal, t: number) =>
      addFoodEntry(db, { date: D, meal, food: f, portion: { unit: 'base', amount: 50 } }, t);
    eat(oats, 'breakfast', 1);
    [2, 3, 4].forEach((t) => eat(rice, 'lunch', t));
    eat(milk, 'breakfast', 5);
    eat(milk, 'dinner', 6);
    expect(pick('breakfast', 'frequent')).toEqual(['Milch', 'Hafer', 'Reis']);
    expect(pick('lunch', 'frequent')[0]).toBe('Reis');
    expect(pick('lunch', 'recent')).toEqual(['Milch', 'Reis', 'Hafer']);
  });

  it('merkt sich die Menge, bevorzugt aus derselben Mahlzeit', () => {
    const bread = food('Brot', 250, [{ id: 'slice', label: '1 Scheibe', amount: 50 }]);
    addFoodEntry(
      db,
      { date: D, meal: 'breakfast', food: bread, portion: { unit: 'serving', servingId: 'slice', count: 2 } },
      1,
    );
    addFoodEntry(db, { date: D, meal: 'dinner', food: bread, portion: { unit: 'base', amount: 80 } }, 2);
    const portion = (meal: Meal) => pickFoods(db, { meal, sort: 'frequent', today: D })[0].portion;
    expect(portion('breakfast')).toEqual({ unit: 'serving', servingId: 'slice', count: 2 });
    expect(portion('dinner')).toEqual({ unit: 'base', amount: 80 });
    expect(portion('lunch')).toEqual({ unit: 'base', amount: 80 });
  });

  it('zeigt eigene auch ungegessen, gelöschte nicht', () => {
    const a = food('Neu');
    expect(pick('snack', 'frequent')).toEqual([]);
    expect(pick('snack', 'own')).toEqual(['Neu']);
    deleteFood(db, a.id);
    expect(pick('snack', 'own')).toEqual([]);
  });
});

it('schreibt Mengen lesbar', () => {
  const f = (amount: number | null, servingLabel: string | null = null, servingCount: number | null = null) =>
    formatAmount({ amount, baseUnit: 'g', servingLabel, servingCount });
  expect(f(90)).toBe('90 g');
  expect(f(30, '1 Portion (30 g)', 1)).toBe('1 Portion (30 g)');
  expect(f(100, '1 Scheibe', 2)).toBe('2 × Scheibe (100 g)');
  expect(f(null)).toBeNull();
});

describe('Rezepte', () => {
  it('rechnet Zutaten in Portionen um und lässt sich ändern', () => {
    startRecipe(db);
    const beans = toItem(food('Bohnen', 120), { unit: 'base', amount: 400 });
    addTo(db, target('dinner', true), [beans, quickItem({ name: 'Öl', energyKcal: 90, fat: 10 })]);
    const [extra] = addTo(db, target('dinner', true), [beans]);
    removeFrom(db, target('dinner', true), [extra]);
    expect(entries()).toEqual([]);

    const recipe = saveRecipe(db, { name: 'Chili', recipe: { portions: 2, items: getDraft(db)!.items } });
    const portion = { unit: 'serving', servingId: 'portion', count: 1 } as const;
    expect(nutrientsForPortion(recipe, portion).energyKcal).toBeCloseTo((480 + 90) / 2);
    expect(recipe.servings[0].amount).toBe(200);
    expect(pickFoods(db, { meal: 'lunch', sort: 'frequent', recipes: true, today: D })[0].portion).toEqual(portion);
    expect(pickFoods(db, { meal: 'lunch', sort: 'own', today: D }).map((p) => p.food.name)).toEqual(['Bohnen']);
    expect(searchLocalFoods(db, 'chili')).toHaveLength(1);

    addTo(db, target('dinner'), [toItem(recipe, portion)]);
    editRecipe(db, recipe);
    expect(getDraft(db)).toMatchObject({ id: recipe.id, name: 'Chili', portions: '2' });
    saveRecipe(db, { id: recipe.id, name: 'Chili', recipe: { portions: 3, items: getDraft(db)!.items } });
    expect(nutrientsForPortion(getFood(db, recipe.id)!, portion).energyKcal).toBeCloseTo(190);
    // Schon Gegessenes bleibt, wie es war
    expect(entries()[0].nutrients.energyKcal).toBeCloseTo(285);
  });

  it('setzt ein angefangenes Rezept fort und verlangt Name, Zutaten und Portionen', () => {
    startRecipe(db);
    setDraft(db, { ...getDraft(db)!, name: 'Suppe' });
    startRecipe(db);
    expect(getDraft(db)!.name).toBe('Suppe');
    const items = [quickItem({ energyKcal: 50 })];
    expect(() => saveRecipe(db, { name: ' ', recipe: { portions: 1, items } })).toThrow(/Namen/);
    expect(() => saveRecipe(db, { name: 'x', recipe: { portions: 1, items: [] } })).toThrow(/Zutat/);
    expect(() => saveRecipe(db, { name: 'x', recipe: { portions: 0, items } })).toThrow(/Portionen/);
  });
});

describe('Mahlzeiten', () => {
  it('trägt eine gespeicherte Mahlzeit ein und nimmt sie zurück', () => {
    const oats = food('Hafer', 370);
    startMealTemplate(db, [toItem(oats, { unit: 'base', amount: 50 }), quickItem({ name: 'Honig', energyKcal: 60 })]);
    const id = saveMealTemplate(db, { name: 'Porridge', items: getDraft(db)!.items });
    const ids = addTo(db, target(), listMealTemplates(db)[0].items);
    countTemplateUse(db, id);
    expect(entries().map((e) => [e.name, e.nutrients.energyKcal])).toEqual([
      ['Hafer', 185],
      ['Honig', 60],
    ]);
    expect(getFood(db, oats.id)!.useCount).toBe(1);
    expect(listMealTemplates(db)[0].useCount).toBe(1);
    removeFrom(db, target(), ids);
    expect(entries()).toEqual([]);
  });

  it('findet frühere Tage derselben Mahlzeit', () => {
    const oats = food('Hafer');
    const eat = (date: string, meal: Meal) =>
      addFoodEntry(db, { date, meal, food: oats, portion: { unit: 'base', amount: 50 } });
    eat('2026-12-20', 'breakfast');
    eat('2026-12-21', 'breakfast');
    eat('2026-12-21', 'lunch');
    eat(D, 'breakfast');
    eat('2026-09-01', 'breakfast');
    expect(earlierMeals(db, 'breakfast', D).map((d) => [d.date, d.items.length])).toEqual([
      ['2026-12-21', 1],
      ['2026-12-20', 1],
    ]);
  });
});

describe('Essen vom Foto', () => {
  const image: LabelImage = { data: 'AA==', mediaType: 'image/jpeg' };
  const item = { name: 'Reis', grams: 180.4, liquid: false, energyKcal: 130, protein: 2.7, carbs: 28, fat: 0.3 };
  const answer = (isFood: boolean, items: object[]) =>
    vi.fn(async () => ({ isFood, items, note: 'Menge unsicher' })) as unknown as Ask & ReturnType<typeof vi.fn>;

  it('übernimmt die Schätzung und schickt Foto und Hinweis mit', async () => {
    const ask = answer(true, [
      item,
      { ...item, name: 'Bier', liquid: true, energyKcal: 43, protein: 0, carbs: 3, fat: 0 },
    ]);
    const r = await estimateFoodPhoto(ask, image, ' viel Öl ');
    expect(r.foods[0]).toMatchObject({ name: 'Reis', amount: 180, baseUnit: 'g', per100: { energyKcal: 130 } });
    expect(r.foods[1]).toMatchObject({ baseUnit: 'ml', per100: { energyKcal: 43 } });
    expect(ask.mock.calls[0][0]).toMatchObject({ image, prompt: expect.stringContaining('viel Öl') });
  });

  it('begrenzt unmögliche Werte', async () => {
    const r = await estimateFoodPhoto(answer(true, [{ ...item, energyKcal: 5000, grams: 99999 }]), image, '');
    expect(r.foods[0]).toMatchObject({ amount: 3000, per100: { energyKcal: 900 } });
    const low = await estimateFoodPhoto(answer(true, [{ ...item, energyKcal: 1 }]), image, '');
    expect(low.foods[0].per100.energyKcal).toBeGreaterThan(100);
  });

  it('meldet, wenn kein Essen zu sehen ist', async () => {
    await expect(estimateFoodPhoto(answer(false, []), image, '')).rejects.toThrow(/kein Essen/);
    await expect(estimateFoodPhoto(answer(true, [{ ...item, grams: 0 }]), image, '')).rejects.toThrow(/kein Essen/);
  });
});
