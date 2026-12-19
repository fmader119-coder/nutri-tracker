/**
 * Google Gemini mit einem kostenlosen API-Schlüssel aus Google AI Studio.
 * Der Schlüssel liegt nur auf diesem Gerät und geht direkt an generativelanguage.googleapis.com.
 *
 * Welches Modell? Google benennt Modelle regelmäßig neu. Beim Speichern des Schlüssels fragt die
 * App die Modellliste ab und nimmt das neueste stabile „Flash“-Modell, das mit dem Schlüssel
 * tatsächlich antwortet (im Gratis-Kontingent sind nicht immer alle Modelle freigeschaltet).
 */
import { ApiError, GoogleGenAI } from '@google/genai';
import * as z from 'zod/v4';

import { AiError, type Ask } from './tasks';

/** Rückfall, falls die Modellliste nicht abrufbar ist. */
export const GEMINI_FALLBACK_MODEL = 'gemini-2.5-flash';

const client = (apiKey: string) => new GoogleGenAI({ apiKey });

/** JSON-Schema für Gemini (ohne `$schema`, das die API nicht kennt). */
export function toGeminiSchema(schema: z.ZodType): Record<string, unknown> {
  const json = z.toJSONSchema(schema) as Record<string, unknown>;
  delete json.$schema;
  return json;
}

/** Das gespeicherte Modell gibt es nicht mehr (Google hat es abgeschaltet). */
export class GeminiModelGone extends AiError {}

/** Vorübergehend nicht nutzbar (überlastet oder Kontingent dieses Modells aufgebraucht). */
export class GeminiBusy extends AiError {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

/** Ausweichmodelle im Gratis-Kontingent, falls das gewählte gerade überlastet ist. */
export const GEMINI_BACKUP_MODELS = ['gemini-2.5-flash', 'gemini-flash-latest', 'gemini-2.5-flash-lite'];

export function toAiError(e: unknown): unknown {
  if (e instanceof AiError) return e;
  if (e instanceof ApiError) {
    const msg = e.message ?? '';
    if (e.status === 400 && /api key/i.test(msg)) return new AiError('Gemini-API-Schlüssel ungültig.');
    if (e.status === 401 || e.status === 403) return new AiError('Kein Zugriff mit diesem Gemini-Schlüssel.');
    if (e.status === 404) return new GeminiModelGone('Dieses Gemini-Modell ist nicht mehr verfügbar.');
    if (e.status === 429) {
      return new GeminiBusy(
        'Gratis-Kontingent von Gemini gerade aufgebraucht – bitte in ein paar Minuten nochmal.',
        429,
      );
    }
    if (e.status >= 500) {
      return new GeminiBusy(
        `Gemini ist gerade überlastet (Fehler ${e.status}) – bitte gleich nochmal versuchen.`,
        e.status,
      );
    }
    return new AiError(`Gemini-Fehler ${e.status}: ${msg.slice(0, 160)}`);
  }
  if (e instanceof TypeError) return new AiError('Keine Verbindung zu Gemini (offline?).');
  return e;
}

export function geminiAsk(apiKey: string, model: string): Ask {
  return async (opts) => {
    try {
      const res = await client(apiKey).models.generateContent({
        model,
        contents: [
          {
            role: 'user',
            parts: [
              ...(opts.image ? [{ inlineData: { mimeType: opts.image.mediaType, data: opts.image.data } }] : []),
              { text: opts.prompt },
            ],
          },
        ],
        config: {
          systemInstruction: opts.system,
          responseMimeType: 'application/json',
          responseJsonSchema: toGeminiSchema(opts.schema),
          // Denk-Tokens zählen bei neueren Modellen mit – großzügig bemessen
          maxOutputTokens: Math.max(8192, opts.maxTokens * 4),
        },
      });
      const blocked = res.promptFeedback?.blockReason;
      const finish = res.candidates?.[0]?.finishReason;
      if (blocked || finish === 'SAFETY' || finish === 'PROHIBITED_CONTENT') {
        throw new AiError('Gemini hat diese Anfrage abgelehnt.');
      }
      if (finish === 'MAX_TOKENS') throw new AiError('Die Antwort war zu lang – bitte kürzer beschreiben.');
      const text = res.text;
      if (!text) throw new AiError('Gemini hat keine auswertbare Antwort geliefert.');
      const parsed = opts.schema.safeParse(JSON.parse(text));
      if (!parsed.success) throw new AiError('Gemini hat keine auswertbare Antwort geliefert.');
      return parsed.data;
    } catch (e) {
      if (e instanceof SyntaxError) throw new AiError('Gemini hat keine auswertbare Antwort geliefert.');
      throw toAiError(e);
    }
  };
}

/** Sortiert Modellnamen: neueste stabile „gemini-X.Y-flash“ zuerst, dann Vorschau-Versionen. */
export function rankFlashModels(names: string[]): string[] {
  const parsed = names
    .map((n) => n.replace(/^models\//, ''))
    .map((id) => {
      const m = /^gemini-(\d+(?:\.\d+)?)-flash(-preview(?:-[\w-]+)?)?$/.exec(id);
      return m ? { id, version: Number(m[1]), preview: !!m[2] } : null;
    })
    .filter((x): x is { id: string; version: number; preview: boolean } => x !== null);
  parsed.sort((a, b) => Number(a.preview) - Number(b.preview) || b.version - a.version);
  return [...new Set(parsed.map((p) => p.id))];
}

/**
 * Prüft den Schlüssel und findet ein Modell, das damit antwortet.
 * Kostet höchstens ein paar winzige Anfragen aus dem Gratis-Kontingent.
 */
export async function detectGeminiModel(apiKey: string): Promise<string> {
  const ai = client(apiKey);
  let candidates: string[] = [];
  try {
    const names: string[] = [];
    const pager = await ai.models.list({ config: { pageSize: 200 } });
    for await (const m of pager) {
      if (m.name && (!m.supportedActions || m.supportedActions.includes('generateContent'))) names.push(m.name);
    }
    candidates = rankFlashModels(names);
  } catch (e) {
    throw toAiError(e);
  }
  if (!candidates.includes(GEMINI_FALLBACK_MODEL)) candidates.push(GEMINI_FALLBACK_MODEL);

  let lastError: unknown = null;
  for (const model of candidates.slice(0, 5)) {
    try {
      await ai.models.generateContent({
        model,
        contents: 'Antworte nur mit OK.',
        config: { maxOutputTokens: 256 },
      });
      return model;
    } catch (e) {
      lastError = e;
      // Ungültiger Schlüssel: kein weiteres Modell probieren
      if (e instanceof ApiError && e.status === 400 && /api key/i.test(e.message ?? '')) break;
    }
  }
  throw toAiError(lastError);
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Wie geminiAsk, aber robust gegen Überlastung: bei 5xx kurz warten und nochmal,
 * danach (und bei aufgebrauchtem Kontingent oder abgeschaltetem Modell) auf ein
 * Ausweichmodell wechseln. Ist das gewählte Modell abgeschaltet, meldet `onModelGone`
 * das Ersatzmodell, damit es gespeichert wird.
 */
export function geminiAskResilient(apiKey: string, model: string, onModelGone?: (replacement: string) => void): Ask {
  const models = [...new Set([model, ...GEMINI_BACKUP_MODELS])];
  return async (opts) => {
    let last: unknown = null;
    let gone = false;
    for (const m of models) {
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const out = await geminiAsk(apiKey, m)(opts);
          if (gone) onModelGone?.(m);
          return out;
        } catch (e) {
          last = e;
          if (m === model && e instanceof GeminiModelGone) gone = true;
          if (e instanceof GeminiBusy && e.status >= 500 && attempt === 0) {
            await sleep(1500);
            continue;
          }
          break;
        }
      }
      if (!(last instanceof GeminiBusy || last instanceof GeminiModelGone)) throw last;
    }
    throw last;
  };
}
