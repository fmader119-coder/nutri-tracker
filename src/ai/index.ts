/**
 * Einstieg für alle KI-Funktionen. Anbieter:
 * - Gemini (Standard): kostenloser Schlüssel aus Google AI Studio
 * - Claude: kostenpflichtiger Anthropic-Schlüssel
 * Gewählt wird der eingestellte Anbieter, sonst der, für den ein Schlüssel hinterlegt ist.
 */
import { getLocal, setLocal } from '@/data/local';
import { db } from '@/db/client';
import type { TrainingRow } from '@/db/schema';
import { useLocalValue } from '@/hooks/use-training';

import { claudeAsk } from './claude';
import { GEMINI_FALLBACK_MODEL, geminiAskResilient } from './gemini';
import * as tasks from './tasks';

export { AiError, type LabelImage, type LabelReading, type PhotoEstimate, type PhotoFood } from './tasks';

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
    // Ist das gespeicherte Modell abgeschaltet, wird das Ersatzmodell gemerkt.
    return geminiAskResilient(geminiKey!, getLocal(db, 'geminiModel') ?? GEMINI_FALLBACK_MODEL, (m) =>
      setLocal(db, 'geminiModel', m),
    );
  }
  if (provider === 'claude') return claudeAsk(claudeKey!);
  throw new tasks.AiError('Bitte zuerst einen KI-Schlüssel unter „Einstellungen → KI“ hinterlegen.');
}

export const hasAi = () => !!(getLocal(db, 'geminiApiKey') || getLocal(db, 'anthropicApiKey'));

/** Für die Oberfläche: ist eine KI eingerichtet, und welche? */
export function useAi(): { provider: AiProvider | null; name: string } {
  const provider = pickProvider({
    preferred: useLocalValue('aiProvider'),
    geminiKey: useLocalValue('geminiApiKey'),
    claudeKey: useLocalValue('anthropicApiKey'),
  });
  return { provider, name: provider ? AI_NAME[provider] : 'KI' };
}

export const assessTraining = (
  training: TrainingRow,
  history: TrainingRow[],
  ctx: Parameters<typeof tasks.assessTraining>[3],
) => tasks.assessTraining(currentAsk(), training, history, ctx);

export const readNutritionLabel = (image: tasks.LabelImage) => tasks.readNutritionLabel(currentAsk(), image);

export const estimateFoodPhoto = (image: tasks.LabelImage, hint: string) =>
  tasks.estimateFoodPhoto(currentAsk(), image, hint);
