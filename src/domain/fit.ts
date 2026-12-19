/**
 * FIT-Dateien (Suunto, Garmin, …) auswerten: Sportart, Dauer, Energie, Herzfrequenz.
 * Dekodierung mit dem offiziellen FIT JavaScript SDK (@garmin/fitsdk).
 */
import { Decoder, Stream } from '@garmin/fitsdk';

import { downsample, edwardsTrimp, estimateMaxHr, netFromTotal, zoneSeconds, type Sport } from './training';

export interface FitSummary {
  sport: Sport;
  /** Rohwerte aus der Datei, z. B. „training / strengthTraining / Krafttraining“ */
  sportRaw: string;
  startedAt: number;
  durationS: number;
  elapsedS: number;
  distanceM: number | null;
  ascentM: number | null;
  kcalTotal: number | null;
  kcalNet: number | null;
  avgHr: number | null;
  maxHr: number | null;
  /** HFmax, mit der die Zonen berechnet wurden */
  zoneMaxHr: number | null;
  /** Sekunden in Zone 1–5 */
  zones: number[] | null;
  trimp: number | null;
  /** [Sekunden seit Start, HF] – ausgedünnt */
  hrSeries: [number, number][];
  device: string | null;
}

const KEYWORDS: [Sport, RegExp][] = [
  ['bouldering', /boulder/i],
  ['climbing', /climb|kletter|rock|wall/i],
  ['strength', /strength|kraft|weight|gym|crossfit|hiit|training/i],
  ['running', /run|lauf|jog|trail/i],
  ['cycling', /cycl|bik|\brad|ride/i],
  ['hiking', /hik|wander|walk|mountain|berg/i],
];

/**
 * Ordnet Sportart/Untersportart/Profilname einer App-Kategorie zu.
 * Spezifische Kategorien (Bouldern, Klettern) gewinnen vor allgemeinen („training“).
 */
export function mapSport(...names: (string | number | null | undefined)[]): Sport {
  const parts = names.filter((n): n is string => typeof n === 'string' && n.length > 0);
  for (const [sport, re] of KEYWORDS) if (parts.some((p) => re.test(p))) return sport;
  return 'other';
}

const toMs = (d: unknown): number | null =>
  d instanceof Date ? d.getTime() : typeof d === 'number' ? d * 1000 + 631065600000 : null;

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

export function isFitFile(bytes: Uint8Array): boolean {
  return Decoder.isFIT(Stream.fromByteArray(Array.from(bytes)));
}

export function parseFit(bytes: Uint8Array, opts: { weightKg?: number; maxHr?: number } = {}): FitSummary {
  const stream = Stream.fromByteArray(Array.from(bytes));
  if (!Decoder.isFIT(stream)) throw new Error('Das ist keine gültige FIT-Datei.');
  const decoder = new Decoder(stream);
  const { messages, errors } = decoder.read({ mergeHeartRates: true });
  const session = messages.sessionMesgs?.[0];
  const records = messages.recordMesgs ?? [];
  if (!session && records.length === 0) {
    throw new Error(errors[0]?.message ?? 'Die Datei enthält kein Training.');
  }

  const sportMesg = messages.sportMesgs?.[0];
  const rawNames = [
    session?.sport ?? sportMesg?.sport,
    session?.subSport ?? sportMesg?.subSport,
    sportMesg?.name,
    session?.sportProfileName,
  ] as (string | number | undefined)[];
  const sport = mapSport(...rawNames);

  const firstTs = toMs(records[0]?.timestamp);
  const startedAt = toMs(session?.startTime) ?? firstTs ?? Date.now();
  const lastTs = toMs(records.at(-1)?.timestamp);
  const elapsedS = num(session?.totalElapsedTime) ?? (lastTs && firstTs ? (lastTs - firstTs) / 1000 : 0);
  const durationS = num(session?.totalTimerTime) ?? elapsedS;

  const hrPoints: { t: number; hr: number }[] = [];
  for (const r of records) {
    const ts = toMs(r.timestamp);
    const hr = num(r.heartRate);
    if (ts == null || hr == null || hr < 30 || hr > 240) continue;
    hrPoints.push({ t: (ts - startedAt) / 1000, hr });
  }

  const observedMax = num(session?.maxHeartRate) ?? (hrPoints.length ? Math.max(...hrPoints.map((p) => p.hr)) : null);
  const avgHr =
    num(session?.avgHeartRate) ??
    (hrPoints.length ? Math.round(hrPoints.reduce((s, p) => s + p.hr, 0) / hrPoints.length) : null);
  const zoneMaxHr = hrPoints.length ? (opts.maxHr ?? estimateMaxHr(observedMax ?? undefined)) : null;
  const zones = zoneMaxHr ? zoneSeconds(hrPoints, zoneMaxHr) : null;

  const kcalTotal = num(session?.totalCalories);
  const device = messages.fileIdMesgs?.[0]?.manufacturer;

  return {
    sport,
    sportRaw: rawNames.filter((n) => n != null && n !== '').join(' / ') || 'unbekannt',
    startedAt,
    durationS: Math.round(durationS),
    elapsedS: Math.round(elapsedS),
    distanceM: num(session?.totalDistance),
    ascentM: num(session?.totalAscent),
    kcalTotal,
    kcalNet: kcalTotal != null ? netFromTotal(kcalTotal, durationS, opts.weightKg) : null,
    avgHr,
    maxHr: observedMax,
    zoneMaxHr,
    zones,
    trimp: zones ? edwardsTrimp(zones) : null,
    hrSeries: downsample(hrPoints),
    device: typeof device === 'string' ? device : null,
  };
}
