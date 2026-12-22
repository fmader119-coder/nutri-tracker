import { afterEach, describe, expect, it, vi } from 'vitest';
import * as z from 'zod/v4';

import { geminiAsk, geminiAskResilient, rankFlashModels, thinkingFor, toGeminiSchema } from '@/ai/gemini';
import { AiError } from '@/ai/tasks';

describe('rankFlashModels', () => {
  it('nimmt das neueste stabile Flash-Modell zuerst', () => {
    expect(
      rankFlashModels([
        'models/gemini-2.5-flash',
        'models/gemini-3.5-flash-preview-11-2026',
        'models/gemini-3-flash',
        'models/gemini-2.5-pro',
        'models/gemini-2.5-flash-lite',
        'models/text-embedding-004',
      ]),
    ).toEqual(['gemini-3-flash', 'gemini-2.5-flash', 'gemini-2.5-flash-lite', 'gemini-3.5-flash-preview-11-2026']);
  });
});

describe('toGeminiSchema', () => {
  it('entfernt $schema und behält die Struktur', () => {
    const s = toGeminiSchema(z.object({ a: z.number(), b: z.string().nullable() }));
    expect(s.$schema).toBeUndefined();
    expect(s.type).toBe('object');
    expect(s.required).toEqual(['a', 'b']);
  });
});

describe('geminiAsk', () => {
  afterEach(() => vi.unstubAllGlobals());

  const respond = (body: unknown, status = 200) =>
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } }),
      ),
    );
  const schema = z.object({ kcal: z.number() });
  const opts = { system: 's', prompt: 'p', schema, effort: 'low' as const, maxTokens: 100 };

  it('liefert das geprüfte JSON', async () => {
    respond({ candidates: [{ content: { role: 'model', parts: [{ text: '{"kcal": 250}' }] }, finishReason: 'STOP' }] });
    await expect(geminiAsk('k', 'gemini-2.5-flash')(opts)).resolves.toEqual({ kcal: 250 });
  });

  it('meldet Schema-Verstöße als AiError', async () => {
    respond({
      candidates: [{ content: { role: 'model', parts: [{ text: '{"kcal": "viel"}' }] }, finishReason: 'STOP' }],
    });
    await expect(geminiAsk('k', 'm')(opts)).rejects.toBeInstanceOf(AiError);
  });

  it('übersetzt das aufgebrauchte Gratis-Kontingent', async () => {
    respond({ error: { code: 429, message: 'quota', status: 'RESOURCE_EXHAUSTED' } }, 429);
    await expect(geminiAsk('k', 'm')(opts)).rejects.toThrow(/Gratis-Kontingent/);
  });
});

describe('geminiAskResilient', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });
  const schema = z.object({ kcal: z.number() });
  const opts = { system: 's', prompt: 'p', schema, effort: 'low' as const, maxTokens: 100 };
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  const ok = json({
    candidates: [{ content: { role: 'model', parts: [{ text: '{"kcal": 1}' }] }, finishReason: 'STOP' }],
  });
  const busy = () => json({ error: { code: 503, message: 'The model is overloaded.', status: 'UNAVAILABLE' } }, 503);

  it('weicht bei Überlastung auf ein anderes Modell aus', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout'] });
    const urls: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        urls.push(String(url));
        return String(url).includes('gemini-3-flash') ? busy() : ok.clone();
      }),
    );
    const p = geminiAskResilient('k', 'gemini-3-flash')(opts);
    await vi.runAllTimersAsync();
    await expect(p).resolves.toEqual({ kcal: 1 });
    expect(urls.filter((u) => u.includes('gemini-3-flash'))).toHaveLength(2);
    expect(urls.at(-1)).toContain('gemini-flash-latest');
  });

  const gone = () => json({ error: { code: 404, message: 'no longer available', status: 'NOT_FOUND' } }, 404);
  const google = (names: string[], answer: (url: string) => Response) =>
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) =>
        String(url).includes(':generateContent')
          ? answer(String(url))
          : json({
              models: names.map((n) => ({ name: `models/${n}`, supportedGenerationMethods: ['generateContent'] })),
            }),
      ),
    );

  it('findet nach einer Abschaltung über die Modellliste ein neues Modell und merkt es', async () => {
    google(['gemini-2.5-flash', 'gemini-9-flash', 'gemini-9.1-flash'], (u) =>
      u.includes('gemini-9-flash') ? ok.clone() : gone(),
    );
    const replaced = vi.fn();
    await expect(geminiAskResilient('k', 'gemini-2.5-flash', replaced)(opts)).resolves.toEqual({ kcal: 1 });
    expect(replaced).toHaveBeenCalledWith('gemini-9-flash');
  });

  it('meldet ein aufgebrauchtes Kontingent, auch wenn die Ausweichmodelle abgeschaltet sind', async () => {
    google(['gemini-9-flash', 'gemini-2.5-flash'], (u) =>
      u.includes('gemini-9-flash')
        ? json({ error: { code: 429, message: 'quota', status: 'RESOURCE_EXHAUSTED' } }, 429)
        : gone(),
    );
    await expect(geminiAskResilient('k', 'gemini-9-flash')(opts)).rejects.toThrow(/Gratis-Kontingent/);
  });

  it('gibt Schlüsselfehler sofort weiter', async () => {
    const f = vi.fn(async () =>
      json({ error: { code: 400, message: 'API key not valid.', status: 'INVALID_ARGUMENT' } }, 400),
    );
    vi.stubGlobal('fetch', f);
    await expect(geminiAskResilient('k', 'gemini-3-flash')(opts)).rejects.toThrow(/ungültig/);
    expect(f).toHaveBeenCalledTimes(1);
  });
});

describe('Zeitlimit', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('bricht hängende Anfragen ab und nimmt ein anderes Modell', async () => {
    const urls: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string, init?: RequestInit) => {
        urls.push(String(url));
        if (String(url).includes('gemini-3-flash')) {
          return new Promise<Response>((_, reject) =>
            init?.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError'))),
          );
        }
        return Promise.resolve(
          new Response(
            JSON.stringify({
              candidates: [{ content: { role: 'model', parts: [{ text: '{"kcal": 2}' }] }, finishReason: 'STOP' }],
            }),
            { headers: { 'content-type': 'application/json' } },
          ),
        );
      }),
    );
    const ask = geminiAsk('k', 'gemini-3-flash', 50);
    await expect(
      ask({ system: 's', prompt: 'p', schema: z.object({ kcal: z.number() }), effort: 'low', maxTokens: 10 }),
    ).rejects.toThrow(/Zeitüberschreitung/);
  });

  it('wählt wenig Denkaufwand je nach Modell', () => {
    expect(thinkingFor('gemini-3-flash')).toEqual({ thinkingLevel: 'LOW' });
    expect(thinkingFor('gemini-2.5-flash')).toEqual({ thinkingBudget: 0 });
    expect(thinkingFor('gemini-2.5-flash-lite')).toBeUndefined();
    expect(thinkingFor('gemini-flash-latest')).toBeUndefined();
  });
});

describe('Denk-Einstellung', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('versucht es ohne, wenn das Modell sie ablehnt', async () => {
    const bodies: Record<string, unknown>[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_url: string, init?: RequestInit) => {
        const body = JSON.parse(String(init?.body));
        bodies.push(body);
        if (body.generationConfig?.thinkingConfig) {
          return new Response(
            JSON.stringify({
              error: { code: 400, message: 'thinking_level is not supported', status: 'INVALID_ARGUMENT' },
            }),
            { status: 400, headers: { 'content-type': 'application/json' } },
          );
        }
        return new Response(
          JSON.stringify({
            candidates: [{ content: { role: 'model', parts: [{ text: '{"kcal": 3}' }] }, finishReason: 'STOP' }],
          }),
          { headers: { 'content-type': 'application/json' } },
        );
      }),
    );
    const ask = geminiAsk('k', 'gemini-3-flash');
    await expect(
      ask({ system: 's', prompt: 'p', schema: z.object({ kcal: z.number() }), effort: 'low', maxTokens: 10 }),
    ).resolves.toEqual({ kcal: 3 });
    expect(bodies).toHaveLength(2);
  });
});
