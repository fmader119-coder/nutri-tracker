/**
 * Einstieg für alle KI-Funktionen. Anbieter:
 * - Gemini (Standard): kostenloser Schlüssel aus Google AI Studio
 * - Claude: kostenpflichtiger Anthropic-Schlüssel
 * Gewählt wird der eingestellte Anbieter, sonst der, für den ein Schlüssel hinterlegt ist.
 */
import { getLocal, setLocal } from '@/data/local';
import { db } from '@/db/client';
import type { TrainingRow } from '@/db/schema';
import type { PlannedSession } from '@/domain/training';
import { useLocalValue } from '@/hooks/use-training';

import { claudeAsk } from './claude';
import { detectGeminiModel, GEMINI_FALLBACK_MODEL, geminiAsk, GeminiModelGone } from './gemini';
import * as tasks from './tasks';

export { AiError, type LabelImage, type LabelReading, type ParsedDay } from './tasks';

export type AiProvider = 'gemini' | 'claude';
export const AI_NAME: Record<AiProvider, string> = { gemini: 'Gemini', claude: 'Claude' };

export function pickProvider(v: {
  preferred: string | null;
  geminiKey: string | null;
  claudeKey: string | null;
}): AiProvider | null {
  if (v.preferred === 'claude' && v.claudeKey) return 'claude';
  if (v.preferred === 'gemini' && v.geminiKey) return 'gemini';
  if (v.geminiKey) return 'gemini';
  if (v.claudeKey) return 'claude';
  return null;
}

function currentAsk(): tasks.Ask {
  const geminiKey = getLocal(db, 'geminiApiKey');
  const claudeKey = getLocal(db, 'anthropicApiKey');
  const provider = pickProvider({ preferred: getLocal(db, 'aiProvider'), geminiKey, claudeKey });
  if (provider === 'gemini') {
    const ask = geminiAsk(geminiKey!, getLocal(db, 'geminiModel') ?? GEMINI_FALLBACK_MODEL);
    // Hat Google das Modell abgeschaltet, einmal neu suchen und merken.
    return async (opts) => {
      try {
        return await ask(opts);
      } catch (e) {
        if (!(e instanceof GeminiModelGone)) throw e;
        const model = await detectGeminiModel(geminiKey!);
        setLocal(db, 'geminiModel', model);
        return geminiAsk(geminiKey!, model)(opts);
      }
    };
  }
  if (provider === 'claude') return claudeAsk(claudeKey!);
  throw new tasks.AiError('Bitte zuerst einen KI-Schlüssel unter „Profile → KI“ hinterlegen.');
}

/** Für die Oberfläche: ist eine KI eingerichtet, und welche? */
export function useAi(): { provider: AiProvider | null; name: string } {
  const provider = pickProvider({
    preferred: useLocalValue('aiProvider'),
    geminiKey: useLocalValue('geminiApiKey'),
    claudeKey: useLocalValue('anthropicApiKey'),
  });
  return { provider, name: provider ? AI_NAME[provider] : 'KI' };
}

export const describeTrainingDay = (text: string, ctx: { templates: { name: string; sessions: PlannedSession[] }[] }) =>
  tasks.describeTrainingDay(currentAsk(), text, ctx);

export const assessTraining = (training: TrainingRow, history: TrainingRow[]) =>
  tasks.assessTraining(currentAsk(), training, history);

export const readNutritionLabel = (image: tasks.LabelImage) => tasks.readNutritionLabel(currentAsk(), image);
