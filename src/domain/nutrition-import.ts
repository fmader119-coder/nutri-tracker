/**
 * Tagessummen aus Apple Health importieren (z. B. von einer anderen Ernährungs-App dorthin geschrieben).
 * Der iOS-Kurzbefehl liefert je Nährwert Zeilen „Datum;Wert“; mehrere Zeilen eines Tages werden addiert.
 */
import type { DateKey } from './dates';
import type { StatNutrient } from './stats';
import { findDate } from './weight-import';

export interface ParsedNutrition {
  days: { date: DateKey; value: number }[];
  /** Passt der Text nicht zum gewählten Nährwert? */
  error?: string;
}

const KJ_PER_KCAL = 4.184;
/** Mehr ist an einem Tag nicht plausibel */
const MAX: Record<StatNutrient, number> = { energy: 20_000, protein: 1_000, carbs: 2_500, fat: 1_000 };

/** „2.180,5“, „2180.5“, „2.180“ → Zahl. `commaDecimal`: im Text kommen Kommazahlen vor, Punkte trennen Tausender. */
function toNumber(raw: string, commaDecimal: boolean, energy: boolean): number {
  const comma = raw.lastIndexOf(',');
  const dot = raw.lastIndexOf('.');
  if (comma >= 0 && dot >= 0) {
    const [thousands, decimal] = comma > dot ? [/\./g, ','] : [/,/g, '.'];
    return Number(raw.replace(thousands, '').replace(decimal, '.'));
  }
  if (comma >= 0) return Number(raw.replace(',', '.'));
  // Ein einzelner Punkt vor genau drei Ziffern: bei kcal immer Tausender, bei Gramm nur im deutschen Format
  if (/^\d{1,3}(\.\d{3})+$/.test(raw) && (energy || commaDecimal)) return Number(raw.replace(/\./g, ''));
  return Number(raw);
}

export function parseNutritionText(text: string, nutrient: StatNutrient): ParsedNutrition {
  const energy = nutrient === 'energy';
  if (/\d\s*kg\b/i.test(text)) return { days: [], error: 'Das sind Gewichtswerte (kg).' };
  if (!energy && /\d\s*(kcal|cal|kJ)\b/i.test(text)) return { days: [], error: 'Das sind Kalorien, keine Gramm.' };
  if (energy && /\d\s*g\b/i.test(text)) return { days: [], error: 'Das sind Gramm, keine Kalorien.' };

  const rows = text.split(/\r?\n/).flatMap((line) => {
    const found = findDate(line);
    if (!found) return [];
    const rest = found.rest.includes(';') ? found.rest.slice(found.rest.lastIndexOf(';') + 1) : found.rest;
    const raw = /\d+(?:[.,]\d+)*/.exec(rest)?.[0];
    return raw ? [{ date: found.date, raw, kj: /kJ\b/i.test(rest) }] : [];
  });
  const commaDecimal = rows.some((r) => /,\d+$/.test(r.raw));

  const sums = new Map<DateKey, number>();
  for (const r of rows) {
    const value = toNumber(r.raw, commaDecimal, energy) / (r.kj ? KJ_PER_KCAL : 1);
    if (value > 0) sums.set(r.date, (sums.get(r.date) ?? 0) + value);
  }
  return {
    days: [...sums]
      .filter(([, value]) => value <= MAX[nutrient])
      .map(([date, value]) => ({ date, value: Math.round(value * 10) / 10 }))
      .sort((a, b) => a.date.localeCompare(b.date)),
  };
}
