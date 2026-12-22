/**
 * Tagessummen aus Apple Health importieren (z. B. von einer anderen Ernährungs-App dorthin geschrieben).
 * Der iOS-Kurzbefehl liefert je Nährwert Zeilen „Datum;Wert“; mehrere Zeilen eines Tages werden addiert.
 */
import type { DateKey } from './dates';
import { dateRange, type StatNutrient } from './stats';
import { findDate } from './weight-import';

export interface ParsedNutrition {
  days: { date: DateKey; value: number }[];
  /** Zeilen mit Datum, aber ohne lesbaren Wert, und Tage mit unmöglich hohen Werten */
  skipped: DateKey[];
  /** Tage zwischen dem ersten und letzten, für die nichts im Text steht */
  missing: DateKey[];
  /** Passt der Text nicht zum gewählten Nährwert? */
  error?: string;
}

const KJ_PER_KCAL = 4.184;
/** Mehr ist an einem Tag nicht plausibel */
const MAX: Record<StatNutrient, number> = { energy: 20_000, protein: 1_000, carbs: 2_500, fat: 1_000 };

/** Zahl im Text: Ziffern mit Punkten, Kommas oder (österreichisch/schweizerisch) Leerzeichen und Apostroph dazwischen */
const NUMBER = /\d+(?:[.,]\d+|[ \u00a0\u2009\u202f'’]\d{3}(?!\d))*/;

/**
 * Trennt der Punkt Tausender („2.180“) oder Nachkommastellen („480.123“)? Eine einzelne Zahl verrät das nicht immer,
 * der ganze Text schon – falsch geraten wird aus 480 kcal eine halbe Million.
 */
function dotIsThousands(numbers: string[], max: number): boolean {
  if (numbers.some((n) => /,\d+$/.test(n) || /\..*\./.test(n))) return true;
  const dotted = numbers.filter((n) => n.includes('.'));
  // Zeigt eindeutig Nachkommastellen: nicht genau drei Stellen, führende Null oder ab 1000 ohne Trennung
  if (dotted.some((n) => !/^[1-9]\d{0,2}\.\d{3}$/.test(n)) || numbers.some((n) => /^\d{4,}/.test(n))) return false;
  return max >= MAX.energy && dotted.every((n) => Number(n.replace('.', '')) <= max);
}

function toNumber(raw: string, thousands: boolean): number {
  // „2,180.5“: Komma vor dem Punkt trennt Tausender
  if (raw.includes(',') && raw.lastIndexOf('.') > raw.lastIndexOf(',')) return Number(raw.replace(/,/g, ''));
  return Number((thousands ? raw.replace(/\./g, '') : raw).replace(',', '.'));
}

const NOTHING: ParsedNutrition = { days: [], skipped: [], missing: [] };

export function parseNutritionText(text: string, nutrient: StatNutrient): ParsedNutrition {
  const energy = nutrient === 'energy';
  if (/\d\s*kg\b/i.test(text)) return { ...NOTHING, error: 'Das sind Gewichtswerte (kg).' };
  if (!energy && /\d\s*(kcal|cal|kJ)\b/i.test(text)) return { ...NOTHING, error: 'Das sind Kalorien, keine Gramm.' };
  if (energy && /\d\s*g\b/i.test(text)) return { ...NOTHING, error: 'Das sind Gramm, keine Kalorien.' };

  const skipped = new Set<DateKey>();
  const rows = text.split(/\r?\n/).flatMap((line) => {
    const found = findDate(line);
    if (!found) return [];
    const rest = found.rest.includes(';') ? found.rest.slice(found.rest.lastIndexOf(';') + 1) : found.rest;
    const raw = NUMBER.exec(rest)?.[0].replace(/[^\d.,]/g, '');
    if (!raw) skipped.add(found.date);
    return raw ? [{ date: found.date, raw, kj: /kJ\b/i.test(rest) }] : [];
  });
  const thousands = dotIsThousands(
    rows.map((r) => r.raw),
    MAX[nutrient],
  );

  const sums = new Map<DateKey, number>();
  for (const r of rows) {
    const value = toNumber(r.raw, thousands) / (r.kj ? KJ_PER_KCAL : 1);
    if (Number.isNaN(value)) skipped.add(r.date);
    else if (value > 0) sums.set(r.date, (sums.get(r.date) ?? 0) + value);
  }
  for (const [date, value] of sums) {
    if (value > MAX[nutrient]) {
      skipped.add(date);
      sums.delete(date);
    }
  }
  const days = [...sums]
    .map(([date, value]) => ({ date, value: Math.round(value * 10) / 10 }))
    .sort((a, b) => a.date.localeCompare(b.date));
  return {
    days,
    skipped: [...skipped].sort(),
    missing: days.length
      ? dateRange(days[0].date, days[days.length - 1].date).filter((d) => !sums.has(d) && !skipped.has(d))
      : [],
  };
}
