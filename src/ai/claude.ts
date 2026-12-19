/**
 * Claude (Anthropic) mit dem persönlichen API-Schlüssel – kostenpflichtig, sehr gründlich.
 * Der Schlüssel liegt nur auf diesem Gerät und geht direkt an api.anthropic.com.
 * Serverseitige Fallbacks sind aktiv: lehnt das Modell eine Anfrage ab, beantwortet sie
 * automatisch ein passendes anderes Modell (Beta „server-side-fallback-2026-07-01“).
 */
import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';

import { AiError, type Ask } from './tasks';

export const CLAUDE_MODEL = 'claude-opus-5-5';
const FALLBACK_BETA = 'server-side-fallback-2026-07-01';

function client(apiKey: string) {
  return new Anthropic({ apiKey, dangerouslyAllowBrowser: true, maxRetries: 2, timeout: 90_000 });
}

export function claudeAsk(apiKey: string): Ask {
  return async (opts) => {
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
      if (res.stop_reason === 'refusal') throw new AiError('Claude hat diese Anfrage abgelehnt.');
      if (res.stop_reason === 'max_tokens') throw new AiError('Die Antwort war zu lang – bitte kürzer beschreiben.');
      if (!res.parsed_output) throw new AiError('Claude hat keine auswertbare Antwort geliefert.');
      return res.parsed_output;
    } catch (e) {
      throw toAiError(e);
    }
  };
}

function toAiError(e: unknown): unknown {
  if (e instanceof AiError) return e;
  if (e instanceof Anthropic.AuthenticationError) return new AiError('Claude-API-Schlüssel ungültig.');
  if (e instanceof Anthropic.PermissionDeniedError) return new AiError('Kein Zugriff mit diesem Claude-Schlüssel.');
  if (e instanceof Anthropic.RateLimitError) return new AiError('Zu viele Anfragen – bitte kurz warten.');
  if (e instanceof Anthropic.APIConnectionError) return new AiError('Keine Verbindung zu Claude (offline?).');
  if (e instanceof Anthropic.APIError) return new AiError(`Claude-Fehler ${e.status ?? ''}: ${e.message}`);
  return e;
}

/** Prüft den Schlüssel ohne Kosten (Modellabfrage). */
export async function testClaudeKey(apiKey: string): Promise<void> {
  try {
    await client(apiKey).models.retrieve(CLAUDE_MODEL);
  } catch (e) {
    throw toAiError(e);
  }
}
