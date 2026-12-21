/**
 * Tagebuch: Portionen in Nährwerte umrechnen und Tagessummen bilden.
 */
import type { ResolvedTargets } from './goals';
import { energyFromMacros, scaleNutrients, sumNutrients, type NutrientMap } from './nutrients';

export const MEALS = ['breakfast', 'lunch', 'dinner', 'snack', 'snack2'] as const;
export type Meal = (typeof MEALS)[number];
export const MEAL_LABEL_DE: Record<Meal, string> = {
  breakfast: 'Frühstück',
  lunch: 'Mittagessen',
  dinner: 'Abendessen',
  snack: 'Snack',
  snack2: 'Snack 2',
};
/** Kurz, für schmale Auswahlleisten */
export const MEAL_SHORT_DE: Record<Meal, string> = {
  breakfast: 'Früh',
  lunch: 'Mittag',
  dinner: 'Abend',
  snack: 'Snack',
  snack2: 'Snack 2',
};

/** Aufteilung des Tagesziels in Prozent (zusammen 100) und ob es einen zweiten Snack gibt. */
export interface MealPlan {
  secondSnack: boolean;
  percent: Record<Meal, number>;
}

export const DEFAULT_MEAL_PLAN: MealPlan = {
  secondSnack: false,
  percent: { breakfast: 25, lunch: 35, dinner: 30, snack: 10, snack2: 0 },
};

export const percentSum = (plan: MealPlan): number => MEALS.reduce((sum, m) => sum + plan.percent[m], 0);

/** Zweiten Snack ein-/ausschalten; seine Prozente gehen von der größten Mahlzeit ab bzw. dorthin zurück. */
export function withSecondSnack(plan: MealPlan, on: boolean): MealPlan {
  if (plan.secondSnack === on) return plan;
  const largest = MEALS.filter((m) => m !== 'snack2').reduce((a, b) => (plan.percent[b] > plan.percent[a] ? b : a));
  const moved = on ? 10 : plan.percent.snack2;
  return {
    secondSnack: on,
    percent: {
      ...plan.percent,
      [largest]: plan.percent[largest] + (on ? -moved : moved),
      snack2: on ? moved : 0,
    },
  };
}

/** Sichtbare Mahlzeiten; ein abgeschalteter zweiter Snack bleibt an Tagen mit Einträgen sichtbar. */
export const visibleMeals = (plan: MealPlan, entries: readonly { meal: Meal }[] = []): Meal[] =>
  MEALS.filter((m) => m !== 'snack2' || plan.secondSnack || entries.some((e) => e.meal === 'snack2'));

export type BaseUnit = 'g' | 'ml';

export interface Serving {
  id: string;
  /** z. B. „1 Riegel“, „1 Portion (30 g)“, „1 Packung“ */
  label: string;
  /** Menge in der Basiseinheit des Lebensmittels (g oder ml) */
  amount: number;
}

export interface FoodNutrition {
  baseUnit: BaseUnit;
  /** Werte pro 100 g bzw. 100 ml */
  per100: NutrientMap;
  servings: readonly Serving[];
}

export type Portion =
  | { unit: 'base'; amount: number } // Gramm bzw. Milliliter
  | { unit: 'serving'; servingId: string; count: number };

export function portionToBaseAmount(food: FoodNutrition, portion: Portion): number {
  if (portion.unit === 'base') return portion.amount;
  const serving = food.servings.find((s) => s.id === portion.servingId);
  if (!serving) throw new Error(`Unbekannte Portion: ${portion.servingId}`);
  return serving.amount * portion.count;
}

export function nutrientsForPortion(food: FoodNutrition, portion: Portion): NutrientMap {
  const amount = portionToBaseAmount(food, portion);
  return scaleNutrients(food.per100, amount / 100);
}

/** Quick-Add: nur kcal und/oder Makros. Fehlen kcal, werden sie aus Makros berechnet. */
export function quickAddNutrients(input: {
  energyKcal?: number;
  protein?: number;
  carbs?: number;
  fat?: number;
}): NutrientMap {
  const map: NutrientMap = {};
  if (input.protein !== undefined) map.protein = input.protein;
  if (input.carbs !== undefined) map.carbs = input.carbs;
  if (input.fat !== undefined) map.fat = input.fat;
  map.energyKcal = input.energyKcal ?? energyFromMacros(map);
  return map;
}

export interface DiaryEntryLike {
  meal: Meal;
  nutrients: NutrientMap;
}

export interface Progress {
  consumed: number;
  target: number;
  remaining: number;
  /** 0…1+ (kann > 1 sein, wenn das Ziel überschritten ist) */
  ratio: number;
}

export interface DaySummary {
  total: NutrientMap;
  coverage: ReturnType<typeof sumNutrients>['coverage'];
  entryCount: number;
  byMeal: Record<Meal, MealProgress>;
  energy: Progress;
  protein: Progress;
  carbs: Progress;
  fat: Progress;
  fiber?: Progress;
}

export type MealProgress = Pick<DaySummary, 'energy' | 'protein' | 'carbs' | 'fat'>;

const progress = (consumed: number, target: number): Progress => ({
  consumed,
  target,
  remaining: target - consumed,
  ratio: target > 0 ? consumed / target : 0,
});

export function summarizeDay(
  entries: readonly DiaryEntryLike[],
  targets: ResolvedTargets,
  plan: MealPlan = DEFAULT_MEAL_PLAN,
): DaySummary {
  const { total, coverage } = sumNutrients(entries.map((e) => e.nutrients));
  const byMeal = Object.fromEntries(
    MEALS.map((meal) => {
      const sum = sumNutrients(entries.filter((e) => e.meal === meal).map((e) => e.nutrients)).total;
      const share = plan.percent[meal] / 100;
      return [
        meal,
        {
          energy: progress(sum.energyKcal ?? 0, targets.energyKcal * share),
          protein: progress(sum.protein ?? 0, targets.protein * share),
          carbs: progress(sum.carbs ?? 0, targets.carbs * share),
          fat: progress(sum.fat ?? 0, targets.fat * share),
        },
      ];
    }),
  ) as Record<Meal, MealProgress>;

  return {
    total,
    coverage,
    entryCount: entries.length,
    byMeal,
    energy: progress(total.energyKcal ?? 0, targets.energyKcal),
    protein: progress(total.protein ?? 0, targets.protein),
    carbs: progress(total.carbs ?? 0, targets.carbs),
    fat: progress(total.fat ?? 0, targets.fat),
    fiber: targets.fiberG !== undefined ? progress(total.fiber ?? 0, targets.fiberG) : undefined,
  };
}
