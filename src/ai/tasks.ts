/**
 * KI-Aufgaben, unabhängig vom Anbieter (Gemini oder Claude): Schemas, Prompts, Nachbearbeitung.
 * kcal-Schätzungen der KI übernimmt die App nur in einem plausiblen Rahmen (siehe boundKcal).
 */
import * as z from 'zod/v4';

import type { TrainingAssessment, TrainingRow } from '@/db/schema';
import { energyFromMacros } from '@/domain/nutrients';
import { formatDuration, SPORT_INFO } from '@/domain/training';

/** Verständliche Fehlermeldung für die Oberfläche. */
export class AiError extends Error {}

export interface LabelImage {
  /** Base64 ohne „data:“-Präfix */
  data: string;
  mediaType: 'image/jpeg' | 'image/png' | 'image/webp';
}

export interface AskOptions<T extends z.ZodType> {
  system: string;
  prompt: string;
  schema: T;
  /** Wie gründlich (nur Claude nutzt das direkt) */
  effort: 'low' | 'medium';
  maxTokens: number;
  image?: LabelImage;
}

/** Eine strukturierte Anfrage an das jeweilige Modell. */
export type Ask = <T extends z.ZodType>(opts: AskOptions<T>) => Promise<z.infer<T>>;

// ── Training einschätzen ────────────────────────────────────────────────────

const AssessmentSchema = z.object({
  headline: z.string().describe('Höchstens 8 Wörter'),
  summary: z.string().describe('2–4 Sätze Einschätzung'),
  highlights: z.array(z.string()).describe('2–4 kurze Stichpunkte, z. B. Vergleich zu früheren Einheiten'),
  nextTime: z.string().describe('Ein konkreter Tipp für die nächste Einheit oder Regeneration'),
  kcalNet: z.number().describe('Geschätzter Mehrverbrauch der ganzen Einheit in kcal, OHNE Ruheumsatz'),
  kcalReason: z.string().describe('Ein kurzer Satz: warum dieser Wert, verglichen mit der Uhr'),
});

function describeRow(r: TrainingRow): string {
  const zones = r.zones?.map((s, i) => `Z${i + 1} ${Math.round(s / 60)} min`).join(', ');
  return [
    new Date(r.startedAt).toLocaleDateString('de-DE'),
    SPORT_INFO[r.sport].label,
    `Dauer ${formatDuration(r.durationS)}`,
    r.kcalTotal != null ? `${r.kcalTotal} kcal laut Uhr` : null,
    r.rpe != null ? `RPE ${r.rpe}/10` : null,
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
  ask: Ask,
  training: TrainingRow,
  history: TrainingRow[],
  ctx: { weightKg: number; watchKcal: number | null; rpeKcal: number | null },
): Promise<TrainingAssessment> {
  const curve = (training.hrSeries ?? [])
    .filter((_, i, a) => i % Math.max(1, Math.floor(a.length / 40)) === 0)
    .map(([t, hr]) => `${Math.round(t / 60)}′:${hr}`)
    .join(' ');
  const out = await ask({
    effort: 'medium',
    maxTokens: 4000,
    system:
      'Du bist ein erfahrener Trainer (Klettern, Kraft, Ausdauer). Schätze ein aufgezeichnetes Training ' +
      'kurz und ehrlich auf Deutsch ein (du-Form): Belastung, Verlauf der Herzfrequenz, Vergleich zu früheren ' +
      'Einheiten derselben Sportart. Bei Klettern/Kraft ist die HF nur ein grober Belastungsindikator – sag das, ' +
      'wenn es relevant ist. ' +
      'Schätze außerdem den Mehrverbrauch (netto, ohne Ruheumsatz) aus Uhrwert, HF-Verlauf, Dauer, Gewicht und RPE. ' +
      'Uhren überschätzen Kraft und Klettern oft: HF steigt durch Haltearbeit und Pausen zählen mit. ' +
      'Beim Klettern und Bouldern ist nur etwa ein Drittel der Zeit Kletterzeit – bleib dort eher niedrig; die ' +
      'Referenzwerte sind dafür schon gekürzt. Weiche nur mit gutem Grund von den Referenzwerten ab. Keine medizinischen Diagnosen. Erfinde keine Werte, die nicht in den Daten stehen.',
    prompt:
      `Aktuelles Training (Gerätedaten, Suunto mit Brustgurt):\n${describeRow(training)}\n` +
      `Körpergewicht: ${ctx.weightKg} kg. Referenz netto: Uhr ${ctx.watchKcal ?? 'unbekannt'} kcal, ` +
      `aus Dauer und RPE ${ctx.rpeKcal ?? 'unbekannt'} kcal.\n` +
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

export async function readNutritionLabel(ask: Ask, image: LabelImage): Promise<LabelReading> {
  const out = await ask({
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
    throw new AiError('Auf dem Foto war keine Nährwerttabelle lesbar. Bitte näher und scharf fotografieren.');
  }
  return out;
}

// ── Essen vom Foto schätzen ─────────────────────────────────────────────────

const PhotoSchema = z.object({
  isFood: z.boolean().describe('false, wenn auf dem Foto kein Essen oder Getränk zu sehen ist'),
  items: z
    .array(
      z.object({
        name: z.string().describe('Kurzer deutscher Name, z. B. „Spaghetti, gekocht“'),
        grams: z.number().describe('Geschätzte essbare Menge auf dem Foto in g (Getränke: ml)'),
        liquid: z.boolean().describe('true bei Getränken'),
        energyKcal: z.number().describe('kcal pro 100 g bzw. 100 ml, so wie zubereitet'),
        protein: z.number().describe('Eiweiß in g pro 100 g'),
        carbs: z.number().describe('Kohlenhydrate in g pro 100 g'),
        fat: z.number().describe('Fett in g pro 100 g'),
      }),
    )
    .describe('Bestandteile einzeln, höchstens 8'),
  note: z.string().describe('Ein kurzer Satz: was die Schätzung am unsichersten macht'),
});

export interface PhotoFood {
  name: string;
  amount: number;
  baseUnit: 'g' | 'ml';
  per100: { energyKcal: number; protein: number; carbs: number; fat: number };
}
export interface PhotoEstimate {
  foods: PhotoFood[];
  note: string;
}

const clamp = (v: number, max: number) => (Number.isFinite(v) ? Math.min(max, Math.max(0, v)) : 0);

export async function estimateFoodPhoto(ask: Ask, image: LabelImage, hint: string): Promise<PhotoEstimate> {
  const out = await ask({
    effort: 'medium',
    maxTokens: 3000,
    image,
    system:
      'Du schätzt für ein Ernährungstagebuch Mengen und Nährwerte von Essen auf Fotos. Zerlege ein Gericht in seine ' +
      'wichtigsten Bestandteile (Beilage, Fleisch, Sauce …); ein einzelnes Produkt bleibt ein Eintrag. Schätze die ' +
      'Menge anhand von Teller, Besteck, Hand oder Packung. Liegt das Essen auf einer Küchenwaage, lies die Anzeige ab ' +
      '(auch gedreht) und nimm diesen Wert als Gewicht, sofern er zum Essen passt. Denke an unsichtbares Fett (Öl, Butter, Dressing) und ' +
      'nimm es in die Nährwerte auf. Alle Nährwerte pro 100 g im zubereiteten Zustand, nicht für die ganze Menge. ' +
      'Steht auf einer Packung etwas Lesbares, nutze es. Angaben im Hinweis gehen vor dem Augenschein.',
    prompt: `Was ist auf dem Foto zu essen und zu trinken, und wie viel?${hint.trim() ? `\nHinweis: ${hint.trim().slice(0, 300)}` : ''}`,
    schema: PhotoSchema,
  });
  const foods = out.items
    .slice(0, 8)
    .map((i): PhotoFood => {
      const macros = { protein: clamp(i.protein, 100), carbs: clamp(i.carbs, 100), fat: clamp(i.fat, 100) };
      return {
        name: i.name.trim() || 'Essen',
        amount: Math.round(clamp(i.grams, 3000)),
        baseUnit: i.liquid ? 'ml' : 'g',
        // Weniger kcal, als die Makros enthalten, ist unmöglich; mehr geht (Alkohol)
        per100: {
          ...macros,
          energyKcal: Math.round(Math.max(clamp(i.energyKcal, 900), energyFromMacros(macros) * 0.9)),
        },
      };
    })
    .filter((f) => f.amount > 0);
  if (!out.isFood || !foods.length) {
    throw new AiError(
      'Auf dem Foto war kein Essen erkennbar. Bitte von schräg oben und mit genug Licht fotografieren.',
    );
  }
  return { foods, note: out.note };
}
