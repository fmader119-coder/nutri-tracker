import { sql } from 'drizzle-orm';

import type { AppDb } from '@/db/types';
import { diaryEntries } from '@/db/schema';

/**
 * Alle Tagebucheinträge endgültig löschen. Gewicht, Trainings, Phasen, Produkte, Einstellungen und
 * importierte Health-Werte bleiben (Letztere haben unter „Alte Werte importieren“ einen eigenen Knopf).
 */
export function deleteDiary(db: AppDb): void {
  // „WHERE 1“: Ohne Bedingung meldet SQLite die gelöschten Zeilen nicht, und Ansichten blieben veraltet
  db.delete(diaryEntries).where(sql`1`).run();
}
