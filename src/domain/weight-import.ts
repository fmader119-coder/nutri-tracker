/**
 * Gewichte aus Text importieren – z. B. aus dem iOS-Kurzbefehl, der Apple-Health-Werte
 * (von Xiaomi Home synchronisiert) als „Datum;kg“-Zeilen in die Zwischenablage kopiert.
 *
 * Akzeptiert pro Zeile ein Datum (2026-12-18, 18.12.2026, 18.12.26, „18. Dez. 2026“, optional mit Uhrzeit)
 * und ein Gewicht (Komma oder Punkt, optional „kg“). Pro Tag gilt der späteste Wert.
 */
import type { DateKey } from './dates';

export interface ParsedWeight {
  date: DateKey;
  weightKg: number;
}

const MONTHS: Record<string, number> = {
  jan: 1,
  feb: 2,
  mär: 3,
  mar: 3,
  mrz: 3,
  apr: 4,
  mai: 5,
  may: 5,
  jun: 6,
  jul: 7,
  aug: 8,
  sep: 9,
  okt: 10,
  oct: 10,
  nov: 11,
  dez: 12,
  dec: 12,
};

const pad = (n: number) => String(n).padStart(2, '0');

function validDate(y: number, m: number, d: number): DateKey | null {
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  return `${y}-${pad(m)}-${pad(d)}`;
}

/** Datum + Rest der Zeile (ohne Datum), oder null. */
export function findDate(line: string): { date: DateKey; rest: string; minutes: number } | null {
  let m = /(\d{4})-(\d{1,2})-(\d{1,2})/.exec(line);
  let date: DateKey | null = null;
  if (m) date = validDate(+m[1], +m[2], +m[3]);
  if (!date) {
    m = /(\d{1,2})\.(\d{1,2})\.(\d{2,4})/.exec(line);
    if (m) date = validDate(m[3].length === 2 ? 2000 + +m[3] : +m[3], +m[2], +m[1]);
  }
  if (!date) {
    m = /(\d{1,2})\.?\s+([a-zäA-ZÄ]{3})[a-zä]*\.?\s+(\d{4})/.exec(line);
    const month = m ? MONTHS[m[2].toLowerCase()] : undefined;
    if (m && month) date = validDate(+m[3], month, +m[1]);
  }
  if (!date || !m) return null;
  let rest = line.slice(0, m.index) + ' ' + line.slice(m.index + m[0].length);
  // Uhrzeit samt Zeitzone (ISO 8601: „T07:10:00+01:00“), damit „01“ nicht als Gewicht gilt
  const t = /(\d{1,2}):(\d{2})(?::\d{2}(?:[.,]\d+)?)?(?:\s*(?:GMT|UTC)?[+-]\d{1,2}(?::?\d{2})?)?/.exec(rest);
  const minutes = t ? +t[1] * 60 + +t[2] : -1;
  if (t) rest = rest.slice(0, t.index) + ' ' + rest.slice(t.index + t[0].length);
  return { date, rest, minutes };
}

export function parseWeightText(text: string): ParsedWeight[] {
  const best = new Map<DateKey, { kg: number; minutes: number; order: number }>();
  text.split(/\r?\n/).forEach((line, order) => {
    const found = findDate(line);
    if (!found) return;
    const numbers = (found.rest.match(/\d+(?:[.,]\d+)?/g) ?? []).map((n) => Number(n.replace(',', '.')));
    const kg = numbers.find((n) => n > 20 && n < 400);
    if (kg === undefined) return;
    const prev = best.get(found.date);
    if (!prev || found.minutes > prev.minutes || (found.minutes === prev.minutes && order > prev.order)) {
      best.set(found.date, { kg: Math.round(kg * 100) / 100, minutes: found.minutes, order });
    }
  });
  return [...best.entries()]
    .map(([date, v]) => ({ date, weightKg: v.kg }))
    .sort((a, b) => a.date.localeCompare(b.date));
}
