/**
 * Claude-Anbindung mit dem persönlichen API-Schlüssel der Nutzerin / des Nutzers.
 *
 * - Der Schlüssel liegt nur auf diesem Gerät (siehe data/local.ts) und geht direkt an api.anthropic.com.
 * - Strukturierte Ausgaben (zod) – die App rechnet kcal selbst, Claude versteht nur den Text.
 * - Serverseitige Fallbacks sind aktiv: lehnt das Modell eine Anfrage ab, beantwortet sie
 *   automatisch ein passendes anderes Modell (Beta „server-side-fallback-2026-07-01“).
 */
import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import * as z from 'zod/v4';

import type { TrainingAssessment, TrainingRow } from '@/db/schema';
import {
  formatDuration,
  INTENSITIES,
  SLOTS,
  SPORT_INFO,
  SPORTS,
  type PlannedSession,
  type Sport,
} from '@/domain/training';

export const CLAUDE_MODEL = 'claude-opus-5-5';
const FALLBACK_BETA = 'server-side-fallback-2026-07-01';

export class ClaudeError extends Error {}

export interface LabelImage {
  /** Base64 ohne „data:“-Präfix */
  data: string;
  mediaType: 'image/jpeg' | 'image/png' | 'image/webp';
}

function client(apiKey: string) {
  return new Anthropic({ apiKey, dangerouslyAllowBrowser: true, maxRetries: 2, timeout: 90_000 });
}

async function ask<T extends z.ZodType>(
  apiKey: string,
  opts: {
    system: string;
    prompt: string;
    schema: T;
    effort: 'low' | 'medium';
    maxTokens: number;
    image?: LabelImage;
  },
): Promise<z.infer<T>> {
  if (!apiKey) throw new ClaudeError('Bitte zuerst einen Anthropic-API-Schlüssel in „Profile → Claude“ hinterlegen.');
  try {
    const res = await client(apiKey).beta.messages.parse({
      model: CLAUDE_MODEL,
      max_tokens: opts.maxTokens,
      betas: [FALLBACK_BETA],
      fallbacks: 'default',
      system: opts.system,
      messages: [
        {
          role: 'user',
          content: opts.image
            ? [
                {
                  type: 'image',
                  source: { type: 'base64', media_type: opts.image.mediaType, data: opts.image.data },
                },
                { type: 'text', text: opts.prompt },
              ]
            : opts.prompt,
        },
      ],
      output_config: { effort: opts.effort, format: betaZodOutputFormat(opts.schema) },
    });
    if (res.stop_reason === 'refusal') throw new ClaudeError('Claude hat diese Anfrage abgelehnt.');
    if (res.stop_reason === 'max_tokens') throw new ClaudeError('Die Antwort war zu lang – bitte kürzer beschreiben.');
    if (!res.parsed_output) throw new ClaudeError('Claude hat keine auswertbare Antwort geliefert.');
    return res.parsed_output as z.infer<T>;
  } catch (e) {
    if (e instanceof ClaudeError) throw e;
    if (e instanceof Anthropic.AuthenticationError) throw new ClaudeError('API-Schlüssel ungültig.');
    if (e instanceof Anthropic.PermissionDeniedError) throw new ClaudeError('Kein Zugriff mit diesem API-Schlüssel.');
    if (e instanceof Anthropic.RateLimitError) throw new ClaudeError('Zu viele Anfragen – bitte kurz warten.');
    if (e instanceof Anthropic.APIConnectionError) throw new ClaudeError('Keine Verbindung zu Claude (offline?).');
    if (e instanceof Anthropic.APIError) throw new ClaudeError(`Claude-Fehler ${e.status ?? ''}: ${e.message}`);
    throw e;
  }
}

/** Prüft den Schlüssel mit einer winzigen Anfrage (Modellliste, kostenlos). */
export async function testApiKey(apiKey: string): Promise<void> {
  try {
    await client(apiKey).models.retrieve(CLAUDE_MODEL);
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError) throw new ClaudeError('API-Schlüssel ungültig.');
    if (e instanceof Anthropic.APIConnectionError) throw new ClaudeError('Keine Verbindung zu Claude (offline?).');
    throw e;
  }
}

// ── Trainingstag beschreiben ────────────────────────────────────────────────

const DaySchema = z.object({
  label: z.string().describe('Kurzer Name für den Tag, z. B. „Klettern + Kraft“'),
  sessions: z
    .array(
      z.object({
        sport: z.enum(SPORTS),
        slot: z.enum(SLOTS),
        minutes: z.number().describe('Reine Trainingsdauer in Minuten (inkl. Pausen zwischen Sätzen/Routen)'),
        intensity: z.enum(INTENSITIES),
        note: z.string().nullable().describe('Kurze Zusatzinfo oder null'),
      }),
    )
    .describe('Alle Einheiten des Tages; leer bei Ruhetag'),
  rationale: z.string().describe('Ein Satz auf Deutsch: welche Annahmen getroffen wurden'),
});

export type ParsedDay = { label: string; sessions: PlannedSession[]; rationale: string };

export async function describeTrainingDay(
  apiKey: string,
  text: string,
  ctx: { templates: { name: string; sessions: PlannedSession[] }[] },
): Promise<ParsedDay> {
  const sports = SPORTS.map((s) => `${s} = ${SPORT_INFO[s].label}`).join(', ');
  const out = await ask(apiKey, {
    effort: 'low',
    maxTokens: 2000,
    system:
      'Du wandelst eine kurze deutsche Beschreibung eines Trainingstags in strukturierte Einheiten um. ' +
      `Sportarten: ${sports}. Tageszeiten: morning = Vormittag, midday = Mittag, afternoon = Nachmittag, evening = Abend. ` +
      'Intensität: low = locker, moderate = normal, high = hart/Maximalkraft/Projektieren am Limit. ' +
      'Fehlt die Dauer, nimm typische Werte (Klettern/Bouldern 120 min, Kraft 60 min, Laufen 45 min). ' +
      'Seilklettern/Vorstieg/Toprope = climbing, Bouldern = bouldering, Fingerboard/Gym/Hanteln = strength. ' +
      'Erfinde keine Einheiten, die nicht beschrieben sind. Die kcal berechnet die App selbst.',
    prompt:
      `Bekannte Vorlagen des Nutzers (nur zur Orientierung):\n${ctx.templates
        .map(
          (t) =>
            `- ${t.name}: ${t.sessions.map((s) => `${s.sport} ${s.slot} ${s.minutes} min ${s.intensity}`).join('; ')}`,
        )
        .join('\n')}\n\n` + `Beschreibung des heutigen Tages:\n"""${text.slice(0, 2000)}"""`,
    schema: DaySchema,
  });
  return {
    label: out.label.slice(0, 60),
    rationale: out.rationale,
    sessions: out.sessions
      .filter((s) => s.minutes > 0)
      .map((s) => ({
        sport: s.sport as Sport,
        slot: s.slot,
        intensity: s.intensity,
        minutes: Math.min(600, Math.round(s.minutes)),
        ...(s.note ? { note: s.note.slice(0, 80) } : {}),
      })),
  };
}

// ── Training einschätzen ────────────────────────────────────────────────────

const AssessmentSchema = z.object({
  headline: z.string().describe('Höchstens 8 Wörter'),
  summary: z.string().describe('2–4 Sätze Einschätzung'),
  highlights: z.array(z.string()).describe('2–4 kurze Stichpunkte, z. B. Vergleich zu früheren Einheiten'),
  nextTime: z.string().describe('Ein konkreter Tipp für die nächste Einheit oder Regeneration'),
});

function describeRow(r: TrainingRow): string {
  const zones = r.zones?.map((s, i) => `Z${i + 1} ${Math.round(s / 60)} min`).join(', ');
  return [
    new Date(r.startedAt).toLocaleDateString('de-DE'),
    SPORT_INFO[r.sport].label,
    `Dauer ${formatDuration(r.durationS)}`,
    r.kcalTotal != null ? `${r.kcalTotal} kcal laut Uhr` : null,
    r.avgHr != null ? `Ø HF ${r.avgHr}` : null,
    r.maxHr != null ? `max HF ${r.maxHr}` : null,
    r.trimp != null ? `TRIMP ${r.trimp}` : null,
    zones ? `Zonen (HFmax ${r.zoneMaxHr}): ${zones}` : null,
    r.distanceM ? `${(r.distanceM / 1000).toFixed(1)} km` : null,
    r.ascentM ? `${Math.round(r.ascentM)} hm` : null,
    r.note ? `Notiz: ${r.note}` : null,
  ]
    .filter(Boolean)
    .join(' · ');
}

export async function assessTraining(
  apiKey: string,
  training: TrainingRow,
  history: TrainingRow[],
): Promise<TrainingAssessment> {
  const curve = (training.hrSeries ?? [])
    .filter((_, i, a) => i % Math.max(1, Math.floor(a.length / 40)) === 0)
    .map(([t, hr]) => `${Math.round(t / 60)}′:${hr}`)
    .join(' ');
  const out = await ask(apiKey, {
    effort: 'medium',
    maxTokens: 4000,
    system:
      'Du bist ein erfahrener Trainer (Klettern, Kraft, Ausdauer). Schätze ein aufgezeichnetes Training ' +
      'kurz und ehrlich auf Deutsch ein (du-Form): Belastung, Verlauf der Herzfrequenz, Vergleich zu früheren ' +
      'Einheiten derselben Sportart. Bei Klettern/Kraft ist die HF nur ein grober Belastungsindikator – sag das, ' +
      'wenn es relevant ist. Keine medizinischen Diagnosen. Erfinde keine Werte, die nicht in den Daten stehen.',
    prompt:
      `Aktuelles Training (Gerätedaten, Suunto mit Brustgurt):\n${describeRow(training)}\n` +
      `HF-Verlauf (Minute:HF): ${curve || 'keine HF-Daten'}\n\n` +
      `Frühere Einheiten derselben Sportart (neueste zuerst):\n${
        history.length
          ? history
              .slice(0, 8)
              .map((h) => `- ${describeRow(h)}`)
              .join('\n')
          : '- keine'
      }`,
    schema: AssessmentSchema,
  });
  return { ...out, highlights: out.highlights.slice(0, 4), createdAt: Date.now() };
}

// ── Nährwerttabelle vom Foto lesen ──────────────────────────────────────────

const n = () => z.number().nullable();
const LabelSchema = z.object({
  readable: z.boolean().describe('false, wenn keine Nährwerttabelle erkennbar ist'),
  name: z.string().nullable().describe('Produktname, falls auf dem Foto erkennbar'),
  brand: z.string().nullable(),
  baseUnit: z.enum(['g', 'ml']).describe('ml bei Getränken, sonst g'),
  per100: z.object({
    energyKcal: n(),
    protein: n(),
    carbs: n(),
    fat: n(),
    sugar: n(),
    saturatedFat: n(),
    fiber: n(),
    salt: n(),
  }),
  servingAmount: n().describe('Portionsgröße in g bzw. ml, falls angegeben'),
  servingLabel: z.string().nullable().describe('z. B. „1 Riegel“ oder „1 Portion“'),
});

export type LabelReading = z.infer<typeof LabelSchema>;

export async function readNutritionLabel(apiKey: string, image: LabelImage): Promise<LabelReading> {
  const out = await ask(apiKey, {
    effort: 'low',
    maxTokens: 2000,
    image,
    system:
      'Du liest Nährwerttabellen von Lebensmittelverpackungen ab. Gib die Werte pro 100 g bzw. 100 ml zurück ' +
      '(nicht pro Portion). Energie in kcal; steht nur kJ da, rechne kJ / 4,184. Salz in g. ' +
      'Was nicht lesbar ist, ist null – nichts schätzen oder erfinden.',
    prompt: 'Lies die Nährwerttabelle auf diesem Foto ab.',
    schema: LabelSchema,
  });
  if (!out.readable || out.per100.energyKcal == null) {
    throw new ClaudeError('Auf dem Foto war keine Nährwerttabelle lesbar. Bitte näher und scharf fotografieren.');
  }
  return out;
}
