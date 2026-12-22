/**
 * Google Gemini mit einem kostenlosen API-Schlüssel aus Google AI Studio.
 * Der Schlüssel liegt nur auf diesem Gerät und geht direkt an generativelanguage.googleapis.com.
 *
 * Welches Modell? Google benennt Modelle regelmäßig neu. Beim Speichern des Schlüssels fragt die
 * App die Modellliste ab und nimmt das neueste stabile „Flash“-Modell, das mit dem Schlüssel
 * tatsächlich antwortet (im Gratis-Kontingent sind nicht immer alle Modelle freigeschaltet).
 */
import { ApiError, GoogleGenAI, ThinkingLevel, type ThinkingConfig } from '@google/genai';
import * as z from 'zod/v4';

import { AiError, type Ask } from './tasks';

/** Rückfall, falls die Modellliste nicht abrufbar ist. */
export const GEMINI_FALLBACK_MODEL = 'gemini-flash-latest';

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

/** Nur falls die Modellliste nicht abrufbar ist: Ausweichmodelle (Google schaltet feste Namen irgendwann ab). */
export const GEMINI_BACKUP_MODELS = [GEMINI_FALLBACK_MODEL, 'gemini-3.5-flash-lite', 'gemini-3.6-flash'];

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

/** So lange darf eine einzelne Anfrage dauern, bevor ein anderes Modell probiert wird. */
export const GEMINI_REQUEST_TIMEOUT_MS = 25_000;
/** Obergrenze für alle Versuche zusammen. */
export const GEMINI_TOTAL_TIMEOUT_MS = 60_000;

/**
 * Wenig „Nachdenken“: Die Aufgaben sind einfach, und lange Denkphasen machen die
 * Antwort im Gratis-Kontingent sehr langsam.
 */
export function thinkingFor(model: string): ThinkingConfig | undefined {
  const m = /^gemini-(\d+(?:\.\d+)?)-flash(-lite)?/.exec(model);
  if (!m) return undefined;
  if (Number(m[1]) >= 3) return { thinkingLevel: ThinkingLevel.LOW };
  return m[2] ? undefined : { thinkingBudget: 0 };
}

export function geminiAsk(apiKey: string, model: string, timeoutMs = GEMINI_REQUEST_TIMEOUT_MS): Ask {
  return async (opts) => {
    try {
      return await geminiCall(apiKey, model, timeoutMs, thinkingFor(model), opts);
    } catch (e) {
      // Kennt ein Modell die Denk-Einstellung nicht, ohne sie nochmal
      if (e instanceof ThinkingUnsupported) return geminiCall(apiKey, model, timeoutMs, undefined, opts);
      throw e;
    }
  };
}

class ThinkingUnsupported extends AiError {}

async function geminiCall<T extends z.ZodType>(
  apiKey: string,
  model: string,
  timeoutMs: number,
  thinking: ThinkingConfig | undefined,
  opts: Parameters<Ask>[0] & { schema: T },
): Promise<z.infer<T>> {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), timeoutMs);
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
        abortSignal: abort.signal,
        thinkingConfig: thinking,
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
    if (abort.signal.aborted) throw new GeminiBusy('Gemini antwortet gerade nicht (Zeitüberschreitung).', 408);
    if (thinking && e instanceof ApiError && e.status === 400 && /thinking/i.test(e.message ?? '')) {
      throw new ThinkingUnsupported(e.message);
    }
    if (e instanceof SyntaxError) throw new AiError('Gemini hat keine auswertbare Antwort geliefert.');
    throw toAiError(e);
  } finally {
    clearTimeout(timer);
  }
}

/** Sortiert Modellnamen: neueste stabile „gemini-X.Y-flash“ zuerst („-lite“ nach dem großen), dann Vorschau-Versionen. */
export function rankFlashModels(names: string[]): string[] {
  const parsed = names
    .map((n) => n.replace(/^models\//, ''))
    .map((id) => {
      const m = /^gemini-(\d+(?:\.\d+)?)-flash(-lite)?(-preview(?:-[\w-]+)?)?$/.exec(id);
      return m ? { id, version: Number(m[1]), lite: !!m[2], preview: !!m[3] } : null;
    })
    .filter((x): x is { id: string; version: number; lite: boolean; preview: boolean } => x !== null);
  parsed.sort(
    (a, b) => Number(a.preview) - Number(b.preview) || b.version - a.version || Number(a.lite) - Number(b.lite),
  );
  return [...new Set(parsed.map((p) => p.id))];
}

/** Flash-Modelle, die Google für diesen Schlüssel gerade anbietet, bestes zuerst. */
async function listFlashModels(apiKey: string): Promise<string[]> {
  const names: string[] = [];
  const pager = await client(apiKey).models.list({
    config: { pageSize: 200, abortSignal: AbortSignal.timeout(10_000) },
  });
  for await (const m of pager) {
    if (m.name && (!m.supportedActions || m.supportedActions.includes('generateContent'))) names.push(m.name);
  }
  return rankFlashModels(names);
}

/**
 * Prüft den Schlüssel und findet ein Modell, das damit antwortet.
 * Kostet höchstens ein paar winzige Anfragen aus dem Gratis-Kontingent.
 */
export async function detectGeminiModel(apiKey: string): Promise<string> {
  const ai = client(apiKey);
  let candidates: string[] = [];
  try {
    candidates = await listFlashModels(apiKey);
  } catch (e) {
    throw toAiError(e);
  }
  if (!candidates.includes(GEMINI_FALLBACK_MODEL)) candidates.push(GEMINI_FALLBACK_MODEL);

  let lastError: unknown = null;
  for (const model of candidates.slice(0, 8)) {
    try {
      await ai.models.generateContent({
        model,
        contents: 'Antworte nur mit OK.',
        config: { maxOutputTokens: 256, abortSignal: AbortSignal.timeout(15_000) },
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
 * Wie geminiAsk, aber robust gegen Überlastung: bei 5xx kurz warten und nochmal, danach (und bei
 * aufgebrauchtem Kontingent oder abgeschaltetem Modell) auf ein Ausweichmodell wechseln. Welche es
 * gibt, sagt die Modellliste von Google. Ist das gewählte Modell abgeschaltet, meldet `onModelGone`
 * das Ersatzmodell, damit es gespeichert wird.
 */
export function geminiAskResilient(apiKey: string, model: string, onModelGone?: (replacement: string) => void): Ask {
  return async (opts) => {
    let busy: GeminiBusy | null = null;
    let gone = false;
    const deadline = Date.now() + GEMINI_TOTAL_TIMEOUT_MS;

    const queue = [model];
    for (let i = 0; i < queue.length; i++) {
      const m = queue[i];
      for (let attempt = 0; attempt < 2; attempt++) {
        const left = deadline - Date.now();
        if (left < 5_000) {
          throw new AiError(
            'Gemini ist gerade zu langsam oder überlastet – bitte in ein paar Minuten nochmal versuchen.',
          );
        }
        try {
          const out = await geminiAsk(apiKey, m, Math.min(GEMINI_REQUEST_TIMEOUT_MS, left))(opts);
          if (gone) onModelGone?.(m);
          return out;
        } catch (e) {
          if (e instanceof GeminiBusy) busy ??= e;
          else if (!(e instanceof GeminiModelGone)) throw e;
          else if (i === 0) gone = true;
          if (e instanceof GeminiBusy && e.status >= 500 && attempt === 0 && Date.now() + 1500 < deadline) {
            await sleep(1500);
            continue;
          }
          break;
        }
      }
      if (i === 0) {
        const listed = await listFlashModels(apiKey).catch((): string[] => []);
        queue.push(...(listed.length ? listed : GEMINI_BACKUP_MODELS).filter((b) => b !== model));
      }
    }
    // „Überlastet“ sagt mehr als „abgeschaltet“: später nochmal lohnt sich
    throw busy ?? new AiError('Google bietet für deinen Schlüssel gerade kein passendes Gemini-Modell an.');
  };
}
