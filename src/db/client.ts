import { drizzle } from 'drizzle-orm/expo-sqlite';
import { migrate } from 'drizzle-orm/expo-sqlite/migrator';
import { addDatabaseChangeListener, openDatabaseAsync } from 'expo-sqlite';

import migrations from '../../drizzle/migrations';

import { notifyTablesChanged } from './changes';
import * as schema from './schema';
import type { AppDb } from './types';

/**
 * iOS/Android: expo-sqlite. Eine Verbindung für die ganze App.
 * `db` ist erst nach `initDb()` gesetzt – das Root-Layout rendert vorher keine Screens.
 * Die Web-Variante steht in `client.web.ts` (Metro wählt sie automatisch).
 */
export let db: AppDb;

let opening: Promise<AppDb> | null = null;

export function initDb(): Promise<AppDb> {
  opening ??= (async () => {
    const sqlite = await openDatabaseAsync('nutri.db', { enableChangeListener: true });
    await sqlite.execAsync('PRAGMA journal_mode = WAL;');
    const expoDb = drizzle(sqlite, { schema });
    await migrate(expoDb, migrations);
    addDatabaseChangeListener(({ tableName }) => notifyTablesChanged([tableName]));
    db = expoDb;
    return db;
  })();
  return opening;
}
