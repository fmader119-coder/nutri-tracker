/**
 * Format der mitgelieferten Lebensmittel-Datenbank (public/fooddb, erzeugt von scripts/food-data/build.py)
 * und die Suche darin. Zeilen sind kompakte Arrays; hinten fehlende Werte sind unbekannt.
 */
import type { MappedFood } from './openfoodfacts';
import type { NutrientMap } from './nutrients';

type N = number | null | undefined;
/** [Code, Name, Kategorie, flüssig, kcal, P, K, F, Zucker, ges. Fett, Ballaststoffe, Salz, Alkohol, Portionen, Suchbegriffe] */
export type BasicRow = [
  string,
  string,
  string,
  0 | 1,
  number,
  N?,
  N?,
  N?,
  N?,
  N?,
  N?,
  N?,
  N?,
  ([string, number][] | null)?,
  (string | null)?,
];
/** [Barcode, Name, Marke, flüssig, kcal, P, K, F, Zucker, ges. Fett, Ballaststoffe, Salz, Portion, Portionstext, Packung, Nutri-Score] */
export type ProductRow = [
  string,
  string,
  string | null,
  0 | 1,
  number,
  N?,
  N?,
  N?,
  N?,
  N?,
  N?,
  N?,
  N?,
  (string | null)?,
  N?,
  (string | null)?,
];

/** Kategorien zum Stöbern; Buchstaben sind die Hauptgruppen des BLS. */
export const FOOD_CATEGORIES = [
  { id: 'fruit', label: 'Obst', emoji: '🍎', groups: 'F' },
  { id: 'veg', label: 'Gemüse', emoji: '🥦', groups: 'G' },
  { id: 'potato', label: 'Erdäpfel & Pilze', emoji: '🥔', groups: 'K' },
  { id: 'bread', label: 'Brot', emoji: '🍞', groups: 'B' },
  { id: 'grain', label: 'Getreide & Reis', emoji: '🌾', groups: 'C' },
  { id: 'pasta', label: 'Eier & Nudeln', emoji: '🥚', groups: 'E' },
  { id: 'dairy', label: 'Milch & Käse', emoji: '🧀', groups: 'M' },
  { id: 'meat', label: 'Fleisch', emoji: '🥩', groups: 'UV' },
  { id: 'sausage', label: 'Wurst', emoji: '🥓', groups: 'W' },
  { id: 'fish', label: 'Fisch', emoji: '🐟', groups: 'T' },
  { id: 'legume', label: 'Nüsse & Hülsenfrüchte', emoji: '🥜', groups: 'H' },
  { id: 'fat', label: 'Öle & Fette', emoji: '🫒', groups: 'Q' },
  { id: 'dish', label: 'Gerichte', emoji: '🍲', groups: 'XY' },
  { id: 'sweet', label: 'Süßes', emoji: '🍫', groups: 'SD' },
  { id: 'drink', label: 'Getränke', emoji: '🥤', groups: 'NP' },
  { id: 'spice', label: 'Saucen & Gewürze', emoji: '🧂', groups: 'R' },
] as const;
export type FoodCategoryId = (typeof FOOD_CATEGORIES)[number]['id'];

const nutrients = (v: Partial<Record<keyof NutrientMap, N>>): NutrientMap =>
  Object.fromEntries(Object.entries(v).filter(([, x]) => x != null)) as NutrientMap;

const completeness = (m: NutrientMap) =>
  [m.energyKcal, m.protein, m.carbs, m.fat].filter((v) => v !== undefined).length / 4;

export function basicToFood(r: BasicRow): MappedFood {
  const [code, name, , liquid, energyKcal, protein, carbs, fat, sugar, saturatedFat, fiber, salt, alcohol, servings] =
    r;
  const per100 = nutrients({ energyKcal, protein, carbs, fat, sugar, saturatedFat, fiber, salt, alcohol });
  return {
    source: 'bls',
    sourceId: code,
    barcode: null,
    name,
    brand: null,
    baseUnit: liquid ? 'ml' : 'g',
    per100,
    servings: (servings ?? []).map(([label, amount], i) => ({ id: `s${i}`, label, amount })),
    imageUrl: null,
    nutriScore: null,
    completeness: completeness(per100),
    sourceUpdatedAt: null,
  };
}

export function productToFood(r: ProductRow): MappedFood {
  const [code, name, brand, liquid, energyKcal, protein, carbs, fat, sugar, saturatedFat, fiber, salt] = r;
  const [serving, servingLabel, pack, nutriScore] = [r[12], r[13], r[14], r[15]];
  const per100 = nutrients({ energyKcal, protein, carbs, fat, sugar, saturatedFat, fiber, salt });
  const unit = liquid ? 'ml' : 'g';
  return {
    source: 'off',
    sourceId: code,
    barcode: code,
    name,
    brand: brand ?? null,
    baseUnit: unit,
    per100,
    servings: [
      ...(serving ? [{ id: 'serving', label: servingLabel || `Portion (${serving} ${unit})`, amount: serving }] : []),
      ...(pack ? [{ id: 'package', label: `Packung (${pack} ${unit})`, amount: pack }] : []),
    ],
    imageUrl: null,
    nutriScore: nutriScore ?? null,
    completeness: completeness(per100),
    sourceUpdatedAt: null,
  };
}

/** „Müller Joghurt“ → „muller joghurt“ */
export function normalizeText(s: string): string {
  return s
    .toLowerCase()
    .replace(/ß/g, 'ss')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9%,.]+/g, ' ')
    .trim();
}

export interface IndexItem<R> {
  row: R;
  /** normalisierter Name */
  name: string;
  /** alles Durchsuchbare, mit führendem Leerzeichen (für Wortanfänge) */
  text: string;
  /** Bonus für Bekanntheit */
  boost: number;
}

export const indexBasic = (row: BasicRow, i: number, staples: number): IndexItem<BasicRow> => {
  const name = normalizeText(row[1]);
  return { row, name, text: ` ${name} ${row[14] ? normalizeText(row[14]) : ''} `, boost: i < staples ? 120 : 0 };
};

export const indexProduct = (row: ProductRow, i: number): IndexItem<ProductRow> => {
  const name = normalizeText(row[1]);
  return { row, name, text: ` ${name} ${row[2] ? normalizeText(row[2]) : ''} `, boost: 60 / (1 + i / 2000) };
};

/** Alle Wörter müssen vorkommen; ganze Wörter und Namensanfänge zählen mehr als Treffer mitten im Wort. */
export function searchIndex<R>(items: readonly IndexItem<R>[], query: string, limit: number): R[] {
  const q = normalizeText(query);
  const words = q.split(' ').filter(Boolean).slice(0, 6);
  if (!words.length) return [];
  const hits: { row: R; score: number }[] = [];
  outer: for (const it of items) {
    let score = it.boost;
    for (const w of words) {
      const at = it.text.indexOf(w);
      if (at < 0) continue outer;
      if (it.text.includes(` ${w} `)) score += 60;
      else if (it.text.includes(` ${w}`)) score += 40;
      else if (w.length < 3) continue outer;
    }
    if (it.name === q) score += 100;
    else if (it.name.startsWith(q)) score += 50;
    score -= Math.min(40, it.name.length * 0.6);
    hits.push({ row: it.row, score });
  }
  return hits
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((h) => h.row);
}
