import { eq } from 'drizzle-orm';

import type { AppDb } from '@/db/types';
import { syncState } from '@/db/schema';

/**
 * Nur auf diesem Gerät gespeicherte Werte (Tabelle `sync_state` wird nie synchronisiert),
 * z. B. die persönlichen API-Schlüssel für Gemini oder Claude.
 */
export type LocalKey =
  | 'anthropicApiKey'
  | 'geminiApiKey'
  | 'geminiModel'
  | 'aiProvider'
  | 'maxHr'
  | 'climbingKcal'
  | 'proteinPerKg'
  | 'design'
  /** angefangenes Rezept bzw. angefangene Mahlzeit (siehe data/collections.ts) */
  | 'collectionDraft';

export function getLocal(db: AppDb, key: LocalKey): string | null {
  return db.select().from(syncState).where(eq(syncState.key, key)).get()?.value ?? null;
}

export function setLocal(db: AppDb, key: LocalKey, value: string | null): void {
  if (value == null || value === '') {
    db.delete(syncState).where(eq(syncState.key, key)).run();
    return;
  }
  db.insert(syncState).values({ key, value }).onConflictDoUpdate({ target: syncState.key, set: { value } }).run();
}

export const localQuery = (db: AppDb, key: LocalKey) => db.select().from(syncState).where(eq(syncState.key, key));
