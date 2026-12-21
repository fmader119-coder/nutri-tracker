/**
 * Tage werden als lokaler Kalendertag `YYYY-MM-DD` („DateKey“) gespeichert –
 * unabhängig von Zeitzone und Sommerzeit. Gerechnet wird intern in UTC.
 */

export type DateKey = string;

/** ISO-Wochentag: 1 = Montag … 7 = Sonntag */
export type IsoWeekday = 1 | 2 | 3 | 4 | 5 | 6 | 7;
export const ISO_WEEKDAYS: readonly IsoWeekday[] = [1, 2, 3, 4, 5, 6, 7];
export const WEEKDAY_SHORT_DE: Record<IsoWeekday, string> = {
  1: 'Mo',
  2: 'Di',
  3: 'Mi',
  4: 'Do',
  5: 'Fr',
  6: 'Sa',
  7: 'So',
};

export const MONTHS_DE = [
  'Jänner',
  'Februar',
  'März',
  'April',
  'Mai',
  'Juni',
  'Juli',
  'August',
  'September',
  'Oktober',
  'November',
  'Dezember',
] as const;
const MONTHS_SHORT_DE = [
  'Jan.',
  'Feb.',
  'März',
  'Apr.',
  'Mai',
  'Juni',
  'Juli',
  'Aug.',
  'Sept.',
  'Okt.',
  'Nov.',
  'Dez.',
];

const DATE_KEY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

const pad = (n: number) => String(n).padStart(2, '0');

export function toDateKey(date: Date): DateKey {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function todayKey(now: Date = new Date()): DateKey {
  return toDateKey(now);
}

function parseUtc(key: DateKey): Date {
  const m = DATE_KEY_RE.exec(key);
  if (!m) throw new Error(`Ungültiger DateKey: ${key}`);
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  if (toUtcKey(d) !== key) throw new Error(`Ungültiges Datum: ${key}`);
  return d;
}

function toUtcKey(d: Date): DateKey {
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

export function isDateKey(value: string): value is DateKey {
  try {
    parseUtc(value);
    return true;
  } catch {
    return false;
  }
}

export function addDays(key: DateKey, days: number): DateKey {
  const d = parseUtc(key);
  d.setUTCDate(d.getUTCDate() + days);
  return toUtcKey(d);
}

export function isoWeekday(key: DateKey): IsoWeekday {
  const day = parseUtc(key).getUTCDay(); // 0 = Sonntag
  return (day === 0 ? 7 : day) as IsoWeekday;
}

/** „Heute“, „Gestern“, „Morgen“ oder z. B. „Mi, 17. Dez.“ */
export function formatDayLabel(key: DateKey, today: DateKey = todayKey()): string {
  const diff = daysBetween(today, key);
  if (diff === 0) return 'Heute';
  if (diff === -1) return 'Gestern';
  if (diff === 1) return 'Morgen';
  return `${WEEKDAY_SHORT_DE[isoWeekday(key)]}, ${formatShortDate(key)}`;
}

/** „17. Dez.“ */
export function formatShortDate(key: DateKey): string {
  const d = parseUtc(key);
  return `${d.getUTCDate()}. ${MONTHS_SHORT_DE[d.getUTCMonth()]}`;
}

/** „Montag, 21. Dezember“ */
export function formatLongDate(key: DateKey): string {
  return parseUtc(key).toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
}

/** „Dezember 2026“ */
export function formatMonth(key: DateKey): string {
  const d = parseUtc(key);
  return `${MONTHS_DE[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

/** Tage von `from` bis `to` (negativ, wenn `to` früher liegt). */
export function daysBetween(from: DateKey, to: DateKey): number {
  return Math.round((parseUtc(to).getTime() - parseUtc(from).getTime()) / 86_400_000);
}

/** Erster Tag des Monats, `offset` Monate verschoben. */
export function monthStart(key: DateKey, offset = 0): DateKey {
  const d = parseUtc(key);
  return toUtcKey(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + offset, 1)));
}

/** Volle Kalenderwochen (Mo–So), die den Monat von `key` abdecken. */
export function monthWeeks(key: DateKey): DateKey[][] {
  const first = monthStart(key);
  const next = monthStart(key, 1);
  const weeks: DateKey[][] = [];
  for (let d = addDays(first, 1 - isoWeekday(first)); d < next; d = addDays(d, 7)) {
    weeks.push(Array.from({ length: 7 }, (_, i) => addDays(d, i)));
  }
  return weeks;
}
