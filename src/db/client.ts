import { drizzle, type ExpoSQLiteDatabase } from 'drizzle-orm/expo-sqlite';
import { openDatabaseAsync } from 'expo-sqlite';
import { Platform } from 'react-native';

import * as schema from './schema';

/**
 * Eine Verbindung für die ganze App; `enableChangeListener` treibt `useLiveQuery` an.
 * Die DB wird einmalig asynchron geöffnet (im Web muss dabei der SQLite-Worker
 * laden), danach arbeiten Drizzle und die Repositories synchron.
 * `db` ist erst nach `initDb()` gesetzt – das Root-Layout rendert vorher keine Screens.
 */
export let db: ExpoSQLiteDatabase<typeof schema>;

let opening: Promise<ExpoSQLiteDatabase<typeof schema>> | null = null;

export function initDb(): Promise<ExpoSQLiteDatabase<typeof schema>> {
  opening ??= (async () => {
    const sqlite = await openDatabaseAsync('nutri.db', { enableChangeListener: true });
    if (Platform.OS !== 'web') await sqlite.execAsync('PRAGMA journal_mode = WAL;');
    db = drizzle(sqlite, { schema });
    return db;
  })();
  return opening;
}
