import { describe, expect, it } from 'vitest';

import { resolveGoalSpec, validateGoalSpec, type GoalSpec } from '@/domain/goals';

describe('resolveGoalSpec', () => {
  it('rechnet g/kg-Protein, %-Fett und Rest-Kohlenhydrate', () => {
    const spec: GoalSpec = {
      energyKcal: 2700,
      protein: { mode: 'perKg', value: 2 },
      fat: { mode: 'percent', value: 25 },
      carbs: { mode: 'remainder' },
    };
    const t = resolveGoalSpec(spec, { bodyWeightKg: 80 });
    expect(t.protein).toBe(160); // 2 g × 80 kg
    expect(t.fat).toBe(75); // 25 % von 2700 kcal / 9
    expect(t.carbs).toBe(346); // (2700 − 640 − 675) / 4 = 346,25
    expect(t.warnings).toEqual([]);
  });

  it('warnt, wenn für g/kg kein Gewicht vorhanden ist', () => {
    const t = resolveGoalSpec({
      energyKcal: 2000,
      protein: { mode: 'perKg', value: 2 },
      fat: { mode: 'grams', value: 60 },
      carbs: { mode: 'remainder' },
    });
    expect(t.protein).toBe(0);
    expect(t.warnings).toContainEqual({ code: 'MISSING_BODY_WEIGHT', macro: 'protein' });
  });

  it('meldet, wenn für das Rest-Makro keine Energie übrig bleibt', () => {
    const t = resolveGoalSpec({
      energyKcal: 1000,
      protein: { mode: 'grams', value: 200 },
      fat: { mode: 'grams', value: 50 },
      carbs: { mode: 'remainder' },
    });
    expect(t.carbs).toBe(0);
    expect(t.warnings[0]).toMatchObject({ code: 'NEGATIVE_REMAINDER', macro: 'carbs', missingKcal: 250 });
  });

  it('erkennt widersprüchliche Gramm-Ziele ohne Rest-Makro', () => {
    const t = resolveGoalSpec({
      energyKcal: 2000,
      protein: { mode: 'grams', value: 100 },
      carbs: { mode: 'grams', value: 100 },
      fat: { mode: 'grams', value: 50 },
    });
    expect(t.warnings[0]).toMatchObject({ code: 'ENERGY_MISMATCH', macrosKcal: 1250 });
  });

  it('validiert Eingaben', () => {
    expect(
      validateGoalSpec({
        energyKcal: 0,
        protein: { mode: 'percent', value: 60 },
        fat: { mode: 'percent', value: 50 },
        carbs: { mode: 'remainder' },
      }),
    ).toHaveLength(2);
  });
});
