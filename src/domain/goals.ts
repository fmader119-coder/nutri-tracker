/**
 * Tagesziele: Ein Tagesprofil (z. B. „Ruhetag“, „1× Training“, „2× Training“)
 * beschreibt seine Ziele als `GoalSpec`. Daraus werden konkrete Grammzahlen
 * (`ResolvedTargets`) berechnet – abhängig von Kalorienziel und ggf. Körpergewicht.
 */
import { KCAL_PER_G, type NutrientKey } from './nutrients';

export type MacroKey = 'protein' | 'carbs' | 'fat';
export const MACRO_KEYS: readonly MacroKey[] = ['protein', 'carbs', 'fat'];

/**
 * Wie ein Makroziel angegeben wird:
 * - `grams`:     feste Grammzahl
 * - `percent`:   Anteil an der Tagesenergie in %
 * - `perKg`:     Gramm pro kg Körpergewicht (typisch für Protein)
 * - `remainder`: füllt die verbleibende Energie (typisch für Kohlenhydrate)
 */
export type MacroTarget =
  | { mode: 'grams'; value: number }
  | { mode: 'percent'; value: number }
  | { mode: 'perKg'; value: number }
  | { mode: 'remainder' };

export type MacroMode = MacroTarget['mode'];

export interface RangeTarget {
  min?: number;
  max?: number;
}

export interface GoalSpec {
  energyKcal: number;
  protein: MacroTarget;
  carbs: MacroTarget;
  fat: MacroTarget;
  fiberG?: number;
  waterMl?: number;
  /** Optionale Mikronährstoff-Ziele (Einheit laut Nährstoff-Registry). */
  micros?: Partial<Record<NutrientKey, RangeTarget>>;
}

export interface ResolveContext {
  /** Nötig für `perKg`-Ziele. */
  bodyWeightKg?: number;
}

export type GoalWarning =
  | { code: 'MULTIPLE_REMAINDER' }
  | { code: 'MISSING_BODY_WEIGHT'; macro: MacroKey }
  | { code: 'NEGATIVE_REMAINDER'; macro: MacroKey; missingKcal: number }
  | { code: 'ENERGY_MISMATCH'; macrosKcal: number; energyKcal: number };

export interface ResolvedTargets {
  energyKcal: number;
  protein: number;
  carbs: number;
  fat: number;
  fiberG?: number;
  waterMl?: number;
  micros: Partial<Record<NutrientKey, RangeTarget>>;
  warnings: GoalWarning[];
}

/** Toleranz, ab der Makro-kcal und Kalorienziel als widersprüchlich gelten. */
const ENERGY_MISMATCH_TOLERANCE = 0.05;

export function resolveGoalSpec(spec: GoalSpec, ctx: ResolveContext = {}): ResolvedTargets {
  const warnings: GoalWarning[] = [];
  const energy = Math.max(0, spec.energyKcal);
  const grams: Record<MacroKey, number> = { protein: 0, carbs: 0, fat: 0 };

  const remainderMacros = MACRO_KEYS.filter((k) => spec[k].mode === 'remainder');
  if (remainderMacros.length > 1) warnings.push({ code: 'MULTIPLE_REMAINDER' });

  // 1. Alle festen Ziele auflösen
  for (const key of MACRO_KEYS) {
    const target = spec[key];
    switch (target.mode) {
      case 'grams':
        grams[key] = Math.max(0, target.value);
        break;
      case 'percent':
        grams[key] = (energy * Math.max(0, target.value)) / 100 / KCAL_PER_G[key];
        break;
      case 'perKg':
        if (!ctx.bodyWeightKg || ctx.bodyWeightKg <= 0) {
          warnings.push({ code: 'MISSING_BODY_WEIGHT', macro: key });
          grams[key] = 0;
        } else {
          grams[key] = Math.max(0, target.value) * ctx.bodyWeightKg;
        }
        break;
      case 'remainder':
        break;
    }
  }

  // 2. Rest-Makro(s) füllen die verbleibende Energie (bei mehreren: gleichmäßig in kcal)
  if (remainderMacros.length > 0) {
    const usedKcal = MACRO_KEYS.filter((k) => spec[k].mode !== 'remainder').reduce(
      (sum, k) => sum + grams[k] * KCAL_PER_G[k],
      0,
    );
    const restKcal = energy - usedKcal;
    const share = restKcal / remainderMacros.length;
    for (const key of remainderMacros) {
      if (share < 0) {
        warnings.push({ code: 'NEGATIVE_REMAINDER', macro: key, missingKcal: Math.round(-share) });
        grams[key] = 0;
      } else {
        grams[key] = share / KCAL_PER_G[key];
      }
    }
  } else {
    const macrosKcal = MACRO_KEYS.reduce((sum, k) => sum + grams[k] * KCAL_PER_G[k], 0);
    if (energy > 0 && Math.abs(macrosKcal - energy) / energy > ENERGY_MISMATCH_TOLERANCE) {
      warnings.push({
        code: 'ENERGY_MISMATCH',
        macrosKcal: Math.round(macrosKcal),
        energyKcal: Math.round(energy),
      });
    }
  }

  return {
    energyKcal: Math.round(energy),
    protein: Math.round(grams.protein),
    carbs: Math.round(grams.carbs),
    fat: Math.round(grams.fat),
    fiberG: spec.fiberG,
    waterMl: spec.waterMl,
    micros: { ...(spec.micros ?? {}) },
    warnings,
  };
}

export function describeWarning(w: GoalWarning): string {
  const label: Record<MacroKey, string> = { protein: 'Protein', carbs: 'Kohlenhydrate', fat: 'Fett' };
  switch (w.code) {
    case 'MULTIPLE_REMAINDER':
      return 'Mehrere Makros sind auf „Rest“ gesetzt – die Restenergie wird aufgeteilt.';
    case 'MISSING_BODY_WEIGHT':
      return `${label[w.macro]} ist in g/kg angegeben, aber es ist kein Körpergewicht hinterlegt.`;
    case 'NEGATIVE_REMAINDER':
      return `Für ${label[w.macro]} bleibt keine Energie übrig (${w.missingKcal} kcal zu wenig).`;
    case 'ENERGY_MISMATCH':
      return `Makros ergeben ${w.macrosKcal} kcal, Kalorienziel ist ${w.energyKcal} kcal.`;
  }
}

/** Prüft eine GoalSpec auf formale Fehler (für Formulare / Import / Sync). */
export function validateGoalSpec(spec: GoalSpec): string[] {
  const errors: string[] = [];
  if (!Number.isFinite(spec.energyKcal) || spec.energyKcal <= 0 || spec.energyKcal > 15000) {
    errors.push('Kalorienziel muss zwischen 1 und 15000 kcal liegen.');
  }
  for (const key of MACRO_KEYS) {
    const t = spec[key];
    if (t.mode === 'remainder') continue;
    if (!Number.isFinite(t.value) || t.value < 0) errors.push(`Ungültiger Wert für ${key}.`);
    if (t.mode === 'percent' && t.value > 100) errors.push(`${key}: Prozentwert über 100.`);
  }
  const percentSum = MACRO_KEYS.reduce((s, k) => {
    const t = spec[k];
    return t.mode === 'percent' ? s + t.value : s;
  }, 0);
  if (percentSum > 100) errors.push('Die Prozentanteile der Makros ergeben mehr als 100 %.');
  return errors;
}
