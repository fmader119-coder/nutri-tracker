/**
 * Nährstoff-Registry und Rechenhilfen.
 *
 * Alle Nährwerte werden intern pro Nährstoff in einer festen Einheit gespeichert
 * (siehe `unit`). Lebensmittel speichern Werte pro 100 g bzw. 100 ml,
 * Tagebucheinträge speichern die bereits auf die Menge skalierten Werte (Snapshot).
 */

export type NutrientUnit = 'kcal' | 'g' | 'mg' | 'µg';
export type NutrientCategory = 'energy' | 'macro' | 'detail' | 'mineral' | 'vitamin';

export interface NutrientDef {
  key: NutrientKey;
  label: string;
  unit: NutrientUnit;
  category: NutrientCategory;
}

export const NUTRIENT_KEYS = [
  // Energie & Makros
  'energyKcal',
  'protein',
  'carbs',
  'fat',
  // Details
  'sugar',
  'saturatedFat',
  'fiber',
  'salt',
  'alcohol',
  // Mineralstoffe
  'sodium',
  'potassium',
  'calcium',
  'magnesium',
  'iron',
  'zinc',
  'iodine',
  // Vitamine
  'vitaminA',
  'vitaminD',
  'vitaminE',
  'vitaminK',
  'vitaminC',
  'vitaminB1',
  'vitaminB2',
  'vitaminB6',
  'vitaminB12',
  'folate',
] as const;

export type NutrientKey = (typeof NUTRIENT_KEYS)[number];

/** Teilmenge von Nährwerten; fehlende Werte = unbekannt (nicht 0!). */
export type NutrientMap = Partial<Record<NutrientKey, number>>;

const def = (
  key: NutrientKey,
  label: string,
  unit: NutrientUnit,
  category: NutrientCategory,
): NutrientDef => ({ key, label, unit, category });

export const NUTRIENTS: Record<NutrientKey, NutrientDef> = {
  energyKcal: def('energyKcal', 'Energie', 'kcal', 'energy'),
  protein: def('protein', 'Protein', 'g', 'macro'),
  carbs: def('carbs', 'Kohlenhydrate', 'g', 'macro'),
  fat: def('fat', 'Fett', 'g', 'macro'),
  sugar: def('sugar', 'davon Zucker', 'g', 'detail'),
  saturatedFat: def('saturatedFat', 'davon gesättigte Fettsäuren', 'g', 'detail'),
  fiber: def('fiber', 'Ballaststoffe', 'g', 'detail'),
  salt: def('salt', 'Salz', 'g', 'detail'),
  alcohol: def('alcohol', 'Alkohol', 'g', 'detail'),
  sodium: def('sodium', 'Natrium', 'mg', 'mineral'),
  potassium: def('potassium', 'Kalium', 'mg', 'mineral'),
  calcium: def('calcium', 'Calcium', 'mg', 'mineral'),
  magnesium: def('magnesium', 'Magnesium', 'mg', 'mineral'),
  iron: def('iron', 'Eisen', 'mg', 'mineral'),
  zinc: def('zinc', 'Zink', 'mg', 'mineral'),
  iodine: def('iodine', 'Jod', 'µg', 'mineral'),
  vitaminA: def('vitaminA', 'Vitamin A', 'µg', 'vitamin'),
  vitaminD: def('vitaminD', 'Vitamin D', 'µg', 'vitamin'),
  vitaminE: def('vitaminE', 'Vitamin E', 'mg', 'vitamin'),
  vitaminK: def('vitaminK', 'Vitamin K', 'µg', 'vitamin'),
  vitaminC: def('vitaminC', 'Vitamin C', 'mg', 'vitamin'),
  vitaminB1: def('vitaminB1', 'Vitamin B1', 'mg', 'vitamin'),
  vitaminB2: def('vitaminB2', 'Vitamin B2', 'mg', 'vitamin'),
  vitaminB6: def('vitaminB6', 'Vitamin B6', 'mg', 'vitamin'),
  vitaminB12: def('vitaminB12', 'Vitamin B12', 'µg', 'vitamin'),
  folate: def('folate', 'Folat', 'µg', 'vitamin'),
};

/** kcal pro Gramm (Atwater-Faktoren, wie in der EU-Nährwertkennzeichnung). */
export const KCAL_PER_G = { protein: 4, carbs: 4, fat: 9, fiber: 2, alcohol: 7 } as const;

export function isNutrientKey(value: string): value is NutrientKey {
  return (NUTRIENT_KEYS as readonly string[]).includes(value);
}

/** Skaliert alle Werte mit `factor` (z. B. Menge/100). */
export function scaleNutrients(map: NutrientMap, factor: number): NutrientMap {
  const out: NutrientMap = {};
  for (const key of Object.keys(map) as NutrientKey[]) {
    const v = map[key];
    if (v !== undefined && Number.isFinite(v)) out[key] = v * factor;
  }
  return out;
}

/**
 * Summiert mehrere Nährwert-Maps. Ein Nährstoff taucht im Ergebnis auf, sobald
 * mindestens ein Summand ihn kennt. `coverage` gibt an, wie viele Summanden den
 * Wert kannten – wichtig für Mikros, die bei Markenprodukten oft fehlen.
 */
export function sumNutrients(maps: readonly NutrientMap[]): {
  total: NutrientMap;
  coverage: Partial<Record<NutrientKey, number>>;
} {
  const total: NutrientMap = {};
  const coverage: Partial<Record<NutrientKey, number>> = {};
  for (const map of maps) {
    for (const key of Object.keys(map) as NutrientKey[]) {
      const v = map[key];
      if (v === undefined || !Number.isFinite(v)) continue;
      total[key] = (total[key] ?? 0) + v;
      coverage[key] = (coverage[key] ?? 0) + 1;
    }
  }
  return { total, coverage };
}

/** Energie aus Makros abschätzen (für Quick-Add ohne kcal oder Plausibilitätsprüfung). */
export function energyFromMacros(m: NutrientMap): number {
  return (
    (m.protein ?? 0) * KCAL_PER_G.protein +
    (m.carbs ?? 0) * KCAL_PER_G.carbs +
    (m.fat ?? 0) * KCAL_PER_G.fat +
    (m.fiber ?? 0) * KCAL_PER_G.fiber +
    (m.alcohol ?? 0) * KCAL_PER_G.alcohol
  );
}

/** Rundung für die Anzeige: kcal ganzzahlig, Gramm auf 1 Nachkommastelle unter 10 g. */
export function roundForDisplay(key: NutrientKey, value: number): number {
  const unit = NUTRIENTS[key].unit;
  if (unit === 'kcal') return Math.round(value);
  if (Math.abs(value) >= 10) return Math.round(value);
  return Math.round(value * 10) / 10;
}
