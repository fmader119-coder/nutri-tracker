/**
 * Trainings: Sportarten, Energieschätzung, Herzfrequenzzonen und Trainingslast.
 *
 * Energie (Netto = zusätzlich zum Ruheumsatz, der im Tagesprofil schon steckt):
 *   1. Eigene Werte: Median kcal/min aus hochgeladenen FIT-Trainings derselben Sportart
 *   2. Sonst MET-Schätzung: (MET − 1) × kg × Stunden
 *      MET-Werte aus dem Adult Compendium of Physical Activities 2024 (pacompendium.com).
 *
 * Trainingslast: Edwards-TRIMP = Σ Minuten in Zone i × i (Zonen nach % HFmax).
 */

export const SPORTS = ['climbing', 'bouldering', 'strength', 'running', 'cycling', 'hiking', 'other'] as const;
export type Sport = (typeof SPORTS)[number];

export const SPORT_INFO: Record<Sport, { label: string; emoji: string }> = {
  climbing: { label: 'Klettern', emoji: '🧗' },
  bouldering: { label: 'Bouldern', emoji: '🪨' },
  strength: { label: 'Krafttraining', emoji: '🏋️' },
  running: { label: 'Laufen', emoji: '🏃' },
  cycling: { label: 'Radfahren', emoji: '🚴' },
  hiking: { label: 'Wandern', emoji: '🥾' },
  other: { label: 'Sonstiges', emoji: '⚡' },
};

export const INTENSITIES = ['low', 'moderate', 'high'] as const;
export type Intensity = (typeof INTENSITIES)[number];
export const INTENSITY_LABEL: Record<Intensity, string> = { low: 'locker', moderate: 'mittel', high: 'hart' };

export const SLOTS = ['morning', 'midday', 'afternoon', 'evening'] as const;
export type Slot = (typeof SLOTS)[number];
export const SLOT_LABEL: Record<Slot, string> = {
  morning: 'Vormittag',
  midday: 'Mittag',
  afternoon: 'Nachmittag',
  evening: 'Abend',
};

/**
 * MET je Sportart und Intensität (Compendium 2024; Kraft: 3,5 Mehrfachübungen … 5,8 Zirkel).
 * Klettern/Bouldern: Das Compendium nennt 5,8–8,8 MET nur für die Zeit an der Wand. Eine Einheit besteht aber
 * überwiegend aus Sichern, Ausruhen und Schauen. Annahme: rund 35 % (Klettern) bzw. 30 % (Bouldern) Kletterzeit,
 * der Rest mit 1,8 MET (Stehen/Gehen) – das ergibt die Werte unten für die ganze Einheit inklusive Pausen.
 */
export const MET: Record<Sport, Record<Intensity, number>> = {
  climbing: { low: 3.2, moderate: 3.7, high: 4.3 },
  bouldering: { low: 3.0, moderate: 3.5, high: 3.9 },
  strength: { low: 3.5, moderate: 5.0, high: 5.8 },
  running: { low: 7.0, moderate: 9.8, high: 11.5 },
  cycling: { low: 5.8, moderate: 7.5, high: 10.0 },
  hiking: { low: 5.3, moderate: 6.0, high: 7.8 },
  other: { low: 3.5, moderate: 5.0, high: 7.0 },
};

/** Faktor auf eigene kcal/min-Werte, wenn eine andere Intensität geplant ist. */
const INTENSITY_FACTOR: Record<Intensity, number> = { low: 0.8, moderate: 1, high: 1.2 };

export const DEFAULT_BODY_WEIGHT_KG = 75;

export interface PlannedSession {
  sport: Sport;
  slot: Slot;
  minutes: number;
  intensity: Intensity;
  /** Optional: Beschreibung, z. B. „Projekt 7a“ */
  note?: string;
}

export interface EstimatedSession extends PlannedSession {
  kcal: number;
  basis: 'history' | 'met';
}

/** Was am Tag geplant ist – gespeichert im Tagesplan. Zum kcal-Ziel zählt nur, was geloggt wurde. */
export interface DayTraining {
  label: string;
  templateId?: string | null;
  /** plan = aus der Trainingsphase */
  source: 'template' | 'ai' | 'manual' | 'plan';
  sessions: EstimatedSession[];
  /** Fehlt bei alten Einträgen: dort steckt die Schätzung schon in der kcal-Anpassung des Tages. */
  theoretical?: true;
  /** Kurze Begründung (ältere Einträge) */
  rationale?: string;
}

export const sessionsKcal = (sessions: readonly EstimatedSession[] | undefined): number =>
  (sessions ?? []).reduce((sum, s) => sum + s.kcal, 0);

/** Trainings-kcal, die (nur bei alten Einträgen) schon in der Anpassung des Tages stecken. */
export const bakedKcal = (training: DayTraining | null | undefined): number =>
  training && !training.theoretical ? sessionsKcal(training.sessions) : 0;

export interface TrainingTemplate {
  id: string;
  name: string;
  emoji: string;
  sortOrder: number;
  sessions: PlannedSession[];
}

/** Vorgefertigte Trainingstage (beim ersten Start angelegt). */
export const DEFAULT_TEMPLATES: Omit<TrainingTemplate, 'id' | 'sortOrder'>[] = [
  {
    name: 'Klettern vormittags + Kraft nachmittags',
    emoji: '🧗',
    sessions: [
      { sport: 'climbing', slot: 'morning', minutes: 120, intensity: 'moderate' },
      { sport: 'strength', slot: 'afternoon', minutes: 60, intensity: 'moderate' },
    ],
  },
  {
    name: 'Kraft vormittags + Klettern nachmittags',
    emoji: '🏋️',
    sessions: [
      { sport: 'strength', slot: 'morning', minutes: 60, intensity: 'moderate' },
      { sport: 'climbing', slot: 'afternoon', minutes: 120, intensity: 'moderate' },
    ],
  },
  {
    name: 'Klettern',
    emoji: '🧗',
    sessions: [{ sport: 'climbing', slot: 'afternoon', minutes: 120, intensity: 'moderate' }],
  },
  {
    name: 'Bouldern',
    emoji: '🪨',
    sessions: [{ sport: 'bouldering', slot: 'evening', minutes: 90, intensity: 'high' }],
  },
  {
    name: 'Krafttraining',
    emoji: '🏋️',
    sessions: [{ sport: 'strength', slot: 'afternoon', minutes: 60, intensity: 'moderate' }],
  },
];

/** Netto-kcal aus MET. */
export function metNetKcal(sport: Sport, intensity: Intensity, minutes: number, weightKg: number): number {
  return Math.max(0, (MET[sport][intensity] - 1) * weightKg * (minutes / 60));
}

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/** Eigene Netto-kcal pro Minute je Sportart (Median), aus gespeicherten Trainings. */
export function personalRates(
  history: readonly { sport: Sport; durationS: number; kcalNet: number | null }[],
): Partial<Record<Sport, number>> {
  const by = new Map<Sport, number[]>();
  for (const h of history) {
    if (h.kcalNet == null || h.durationS < 600) continue;
    const list = by.get(h.sport) ?? [];
    list.push(h.kcalNet / (h.durationS / 60));
    by.set(h.sport, list);
  }
  const out: Partial<Record<Sport, number>> = {};
  for (const [sport, list] of by) out[sport] = median(list);
  return out;
}

export function estimateSession(
  s: PlannedSession,
  weightKg: number | undefined,
  rates: Partial<Record<Sport, number>> = {},
): EstimatedSession {
  const rate = rates[s.sport];
  if (rate != null) {
    return { ...s, kcal: Math.round(rate * s.minutes * INTENSITY_FACTOR[s.intensity]), basis: 'history' };
  }
  return {
    ...s,
    kcal: Math.round(metNetKcal(s.sport, s.intensity, s.minutes, weightKg ?? DEFAULT_BODY_WEIGHT_KG)),
    basis: 'met',
  };
}

export function estimateDay(
  sessions: readonly PlannedSession[],
  weightKg: number | undefined,
  rates: Partial<Record<Sport, number>> = {},
): { sessions: EstimatedSession[]; totalKcal: number } {
  const est = sessions.map((s) => estimateSession(s, weightKg, rates));
  return { sessions: est, totalKcal: est.reduce((sum, s) => sum + s.kcal, 0) };
}

// ── Loggen: Dauer + RPE ─────────────────────────────────────────────────────

/** Anstrengung nach der Borg-Skala CR10 (Session-RPE). */
export const RPE_LABEL: Record<number, string> = {
  1: 'sehr leicht',
  2: 'leicht',
  3: 'eher leicht',
  4: 'etwas anstrengend',
  5: 'anstrengend',
  6: 'ziemlich anstrengend',
  7: 'sehr anstrengend',
  8: 'hart',
  9: 'fast alles gegeben',
  10: 'maximal',
};

/** Zwischen locker (RPE 2), mittel (5) und hart (8) wird linear gerechnet, darüber/darunter fortgesetzt. */
const byRpe = (rpe: number, v: Record<Intensity, number>) => {
  const t = (Math.min(10, Math.max(1, rpe)) - 5) / 3;
  return t < 0 ? v.moderate + t * (v.moderate - v.low) : v.moderate + t * (v.high - v.moderate);
};

/** Netto-kcal einer erledigten Einheit aus Dauer und RPE: eigene kcal/min, sonst MET. */
export function estimateLogged(
  s: { sport: Sport; minutes: number; rpe: number },
  weightKg: number | undefined,
  rates: Partial<Record<Sport, number>> = {},
): { kcal: number; basis: 'history' | 'met' } {
  const rate = rates[s.sport];
  if (rate != null) return { kcal: Math.round(rate * s.minutes * byRpe(s.rpe, INTENSITY_FACTOR)), basis: 'history' };
  const net = (byRpe(s.rpe, MET[s.sport]) - 1) * (weightKg ?? DEFAULT_BODY_WEIGHT_KG) * (s.minutes / 60);
  return { kcal: Math.max(0, Math.round(net)), basis: 'met' };
}

/** KI-Schätzung nur in einem plausiblen Rahmen um Uhr- und RPE-Wert übernehmen (±30 %). */
export function boundKcal(kcal: number, references: readonly number[]): number {
  const refs = references.filter((r) => r > 0);
  if (!refs.length) return Math.max(0, Math.round(kcal));
  return Math.round(Math.min(Math.max(...refs) * 1.3, Math.max(Math.min(...refs) * 0.7, kcal)));
}

/** Ordnet geloggte Trainings den geplanten Einheiten zu: zuerst nach Position, dann nach Sportart. */
export function matchSessions<T extends { sport: Sport; planIndex: number | null }>(
  planned: readonly PlannedSession[],
  logged: readonly T[],
): { done: (T | undefined)[]; extra: T[] } {
  const done: (T | undefined)[] = planned.map((_, i) => logged.find((l) => l.planIndex === i));
  const rest = logged.filter((l) => !done.includes(l));
  planned.forEach((s, i) => {
    if (done[i]) return;
    const k = rest.findIndex((l) => l.sport === s.sport);
    if (k >= 0) done[i] = rest.splice(k, 1)[0];
  });
  return { done, extra: rest };
}

// ── Herzfrequenz ────────────────────────────────────────────────────────────

/** Zonengrenzen in % HFmax: Z1 50–60, Z2 60–70, Z3 70–80, Z4 80–90, Z5 ≥ 90 */
export const ZONE_BOUNDS = [0.5, 0.6, 0.7, 0.8, 0.9] as const;

/** HFmax-Schätzung (Tanaka 208 − 0,7 × Alter); ohne Alter aus beobachtetem Maximum. */
export function estimateMaxHr(observedMax?: number, age?: number): number {
  const fromAge = age ? Math.round(208 - 0.7 * age) : undefined;
  if (fromAge && observedMax) return Math.max(fromAge, observedMax);
  return fromAge ?? Math.max(observedMax ?? 0, 185);
}

export function zoneOf(hr: number, maxHr: number): number {
  const r = hr / maxHr;
  let z = 0;
  for (let i = 0; i < ZONE_BOUNDS.length; i++) if (r >= ZONE_BOUNDS[i]) z = i + 1;
  return z; // 0 = unter Zone 1
}

/** Sekunden je Zone 1–5 aus (Zeit in s, HF)-Punkten. Lücken > 30 s zählen nicht. */
export function zoneSeconds(points: readonly { t: number; hr: number }[], maxHr: number): number[] {
  const zones = [0, 0, 0, 0, 0];
  for (let i = 1; i < points.length; i++) {
    const dt = points[i].t - points[i - 1].t;
    if (dt <= 0 || dt > 30) continue;
    const z = zoneOf(points[i - 1].hr, maxHr);
    if (z > 0) zones[z - 1] += dt;
  }
  return zones;
}

/** Edwards-TRIMP aus Sekunden je Zone. */
export function edwardsTrimp(zones: readonly number[]): number {
  return Math.round(zones.reduce((sum, s, i) => sum + (s / 60) * (i + 1), 0));
}

/** Gleichmäßig ausgedünnte HF-Kurve (für Diagramme), höchstens `max` Punkte, Mittelwert je Fenster. */
export function downsample(points: readonly { t: number; hr: number }[], max = 240): [number, number][] {
  if (points.length <= max) return points.map((p) => [Math.round(p.t), Math.round(p.hr)]);
  const out: [number, number][] = [];
  const size = points.length / max;
  for (let i = 0; i < max; i++) {
    const slice = points.slice(Math.floor(i * size), Math.floor((i + 1) * size));
    if (!slice.length) continue;
    const hr = slice.reduce((s, p) => s + p.hr, 0) / slice.length;
    out.push([Math.round(slice[0].t), Math.round(hr)]);
  }
  return out;
}

/** Grundumsatz-Anteil während des Trainings (≈ 1 kcal/kg/h), der im Tagesprofil schon enthalten ist. */
export function netFromTotal(totalKcal: number, durationS: number, weightKg: number | undefined): number {
  const rest = (weightKg ?? DEFAULT_BODY_WEIGHT_KG) * (durationS / 3600);
  return Math.max(0, Math.round(totalKcal - rest));
}

/**
 * Uhren rechnen kcal aus der Herzfrequenz. Beim Klettern treibt Haltearbeit den Puls hoch, ohne dass entsprechend
 * viel Energie verbraucht wird – der Netto-Wert wird deshalb gekürzt (Annahme, kein Messwert).
 */
export const WATCH_FACTOR: Partial<Record<Sport, number>> = { climbing: 0.7, bouldering: 0.7 };

/** kcal der Uhr → Mehrverbrauch fürs Tagesziel. */
export const watchNet = (totalKcal: number, durationS: number, weightKg: number | undefined, sport: Sport): number =>
  Math.round(netFromTotal(totalKcal, durationS, weightKg) * (WATCH_FACTOR[sport] ?? 1));

export const formatDuration = (seconds: number) => {
  const m = Math.round(seconds / 60);
  const h = Math.floor(m / 60);
  return h ? `${h} h ${String(m % 60).padStart(2, '0')} min` : `${m} min`;
};
