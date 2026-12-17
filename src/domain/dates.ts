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
  const diff = Math.round((parseUtc(key).getTime() - parseUtc(today).getTime()) / 86_400_000);
  if (diff === 0) return 'Heute';
  if (diff === -1) return 'Gestern';
  if (diff === 1) return 'Morgen';
  const months = ['Jan.', 'Feb.', 'März', 'Apr.', 'Mai', 'Juni', 'Juli', 'Aug.', 'Sept.', 'Okt.', 'Nov.', 'Dez.'];
  const d = parseUtc(key);
  return `${WEEKDAY_SHORT_DE[isoWeekday(key)]}, ${d.getUTCDate()}. ${months[d.getUTCMonth()]}`;
}
