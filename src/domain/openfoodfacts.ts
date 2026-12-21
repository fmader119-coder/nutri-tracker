/**
 * Mapping von Open-Food-Facts-Produkten (API v2) auf das interne Lebensmittelmodell.
 *
 * OFF liefert Werte in `nutriments.<name>_100g` in der Standardeinheit des
 * Nährstoffs: kcal für `energy-kcal`, kJ für `energy`/`energy-kj` und **Gramm**
 * für alle Massen (auch Vitamine/Mineralstoffe). Wir rechnen auf mg/µg um.
 */
import { normalizeBarcode } from './barcode';
import type { BaseUnit, Serving } from './diary';
import { NUTRIENTS, type NutrientKey, type NutrientMap } from './nutrients';

/** Felder, die wir bei OFF anfragen (`?fields=` hält die Antwort klein). */
export const OFF_FIELDS = [
  'code',
  'product_name',
  'product_name_de',
  'generic_name_de',
  'brands',
  'quantity',
  'product_quantity',
  'product_quantity_unit',
  'serving_size',
  'serving_quantity',
  'serving_quantity_unit',
  'nutriments',
  'image_front_small_url',
  'nutriscore_grade',
  'nova_group',
  'last_modified_t',
] as const;

export interface OffProduct {
  code?: string;
  product_name?: string;
  product_name_de?: string;
  generic_name_de?: string;
  brands?: string;
  quantity?: string;
  product_quantity?: number | string;
  product_quantity_unit?: string;
  serving_size?: string;
  serving_quantity?: number | string;
  serving_quantity_unit?: string;
  nutriments?: Record<string, number | string | undefined>;
  image_front_small_url?: string;
  nutriscore_grade?: string;
  nova_group?: number;
  last_modified_t?: number;
}

export interface MappedFood {
  source: 'off' | 'bls';
  sourceId: string;
  /** null bei Grundnahrungsmitteln */
  barcode: string | null;
  name: string;
  brand: string | null;
  baseUnit: BaseUnit;
  per100: NutrientMap;
  servings: Serving[];
  imageUrl: string | null;
  nutriScore: string | null;
  /** Anteil der Kern-Nährwerte, die vorhanden sind (0…1) – für Qualitätshinweise */
  completeness: number;
  sourceUpdatedAt: number | null;
}

/** OFF-Schlüssel → interner Schlüssel. */
const OFF_KEY_MAP: Partial<Record<NutrientKey, string>> = {
  energyKcal: 'energy-kcal',
  protein: 'proteins',
  carbs: 'carbohydrates',
  fat: 'fat',
  sugar: 'sugars',
  saturatedFat: 'saturated-fat',
  fiber: 'fiber',
  salt: 'salt',
  alcohol: 'alcohol',
  sodium: 'sodium',
  potassium: 'potassium',
  calcium: 'calcium',
  magnesium: 'magnesium',
  iron: 'iron',
  zinc: 'zinc',
  iodine: 'iodine',
  vitaminA: 'vitamin-a',
  vitaminD: 'vitamin-d',
  vitaminE: 'vitamin-e',
  vitaminK: 'vitamin-k',
  vitaminC: 'vitamin-c',
  vitaminB1: 'vitamin-b1',
  vitaminB2: 'vitamin-b2',
  vitaminB6: 'vitamin-b6',
  vitaminB12: 'vitamin-b12',
  folate: 'vitamin-b9',
};

const GRAM_TO_UNIT = { g: 1, mg: 1_000, 'µg': 1_000_000, kcal: 1 } as const;
const CORE: readonly NutrientKey[] = ['energyKcal', 'protein', 'carbs', 'fat'];

function num(value: unknown): number | undefined {
  const n = typeof value === 'string' ? Number(value.replace(',', '.')) : value;
  return typeof n === 'number' && Number.isFinite(n) && n >= 0 ? n : undefined;
}

export function mapOffNutriments(nutriments: OffProduct['nutriments'] = {}): NutrientMap {
  const out: NutrientMap = {};
  for (const [key, offKey] of Object.entries(OFF_KEY_MAP) as [NutrientKey, string][]) {
    const raw = num(nutriments[`${offKey}_100g`]);
    if (raw === undefined) continue;
    const unit = NUTRIENTS[key].unit;
    out[key] = unit === 'kcal' || unit === 'g' ? raw : raw * GRAM_TO_UNIT[unit];
  }
  if (out.energyKcal === undefined) {
    const kj = num(nutriments['energy-kj_100g']) ?? num(nutriments['energy_100g']);
    if (kj !== undefined) out.energyKcal = kj / 4.184;
  }
  if (out.salt === undefined && out.sodium !== undefined) out.salt = (out.sodium / 1000) * 2.5;
  return out;
}

function detectBaseUnit(p: OffProduct): BaseUnit {
  const unit = (p.product_quantity_unit ?? '').toLowerCase();
  if (unit === 'ml' || unit === 'l' || unit === 'cl') return 'ml';
  if (unit === 'g' || unit === 'kg') return 'g';
  return /\d\s*(ml|cl|l)\b/i.test(p.quantity ?? '') ? 'ml' : 'g';
}

function mapServings(p: OffProduct): Serving[] {
  const servings: Serving[] = [];
  const servingQty = num(p.serving_quantity);
  if (servingQty && servingQty > 0) {
    servings.push({ id: 'serving', label: p.serving_size?.trim() || 'Portion', amount: servingQty });
  }
  const packageQty = num(p.product_quantity);
  if (packageQty && packageQty > 0 && packageQty !== servingQty) {
    servings.push({ id: 'package', label: `Packung (${p.quantity?.trim() || packageQty})`, amount: packageQty });
  }
  return servings;
}

/** Gibt `null` zurück, wenn das Produkt für das Tracking unbrauchbar ist. */
export function mapOffProduct(p: OffProduct): MappedFood | null {
  const barcode = p.code ? normalizeBarcode(p.code) : null;
  if (!barcode?.ok) return null;
  const per100 = mapOffNutriments(p.nutriments);
  if (per100.energyKcal === undefined) return null;

  const name = (p.product_name_de || p.product_name || p.generic_name_de || '').trim();
  return {
    source: 'off',
    sourceId: barcode.code,
    barcode: barcode.code,
    name: name || 'Unbenanntes Produkt',
    brand: p.brands?.split(',')[0]?.trim() || null,
    baseUnit: detectBaseUnit(p),
    per100,
    servings: mapServings(p),
    imageUrl: p.image_front_small_url ?? null,
    nutriScore: p.nutriscore_grade && /^[a-e]$/.test(p.nutriscore_grade) ? p.nutriscore_grade : null,
    completeness: CORE.filter((k) => per100[k] !== undefined).length / CORE.length,
    sourceUpdatedAt: p.last_modified_t ? p.last_modified_t * 1000 : null,
  };
}
