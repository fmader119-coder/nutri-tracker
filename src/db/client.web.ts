import { drizzle } from 'drizzle-orm/sql-js';
import { migrate } from 'drizzle-orm/expo-sqlite/migrator';
import { Asset } from 'expo-asset';
import initSqlJs from 'sql.js/dist/sql-wasm-browser.js';

import migrations from '../../drizzle/migrations';

import { notifyTablesChanged, writtenTable } from './changes';
import * as schema from './schema';
import type { AppDb } from './types';
import { loadDatabaseFile, requestPersistentStorage, saveDatabaseFile } from './web-persistence';

/**
 * Web: SQLite als WebAssembly (sql.js) im Hauptthread, gespeichert in IndexedDB.
 * Gleiche Drizzle-API wie auf dem Handy, daher laufen alle Repositories unverändert.
 */
export let db: AppDb;

let opening: Promise<AppDb> | null = null;
const SAVE_DELAY_MS = 300;

export function initDb(): Promise<AppDb> {
  opening ??= (async () => {
    // Metro bündelt die .wasm-Datei als Asset (siehe metro.config.js)
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const wasmUrl = Asset.fromModule(require('sql.js/dist/sql-wasm-browser.wasm')).uri;
    const SQL = await initSqlJs({ locateFile: () => wasmUrl });
    const sqlite = new SQL.Database((await loadDatabaseFile()) ?? undefined);

    // Schreibzugriffe erkennen → Live-Abfragen benachrichtigen und verzögert speichern
    let pending = new Set<string>();
    let saveTimer: ReturnType<typeof setTimeout> | undefined;
    const save = () => {
      clearTimeout(saveTimer);
      saveTimer = undefined;
      saveDatabaseFile(sqlite.export()).catch((e) => console.error('Speichern fehlgeschlagen', e));
    };
    const track = (sql: string) => {
      const table = writtenTable(sql);
      if (!table) return;
      if (pending.size === 0) {
        // nach dem aktuellen (synchronen) Schreibvorgang bzw. der Transaktion
        queueMicrotask(() => {
          const changed = pending;
          pending = new Set();
          notifyTablesChanged(changed);
          clearTimeout(saveTimer);
          saveTimer = setTimeout(save, SAVE_DELAY_MS);
        });
      }
      pending.add(table);
    };
    const prepare = sqlite.prepare.bind(sqlite);
    const exec = sqlite.exec.bind(sqlite);
    const run = sqlite.run.bind(sqlite);
    sqlite.prepare = (sql, params) => (track(sql), prepare(sql, params));
    sqlite.exec = (sql, params) => (track(sql), exec(sql, params));
    sqlite.run = (sql, params) => (track(sql), run(sql, params));

    const webDb = drizzle(sqlite, { schema });
    await migrate(webDb as unknown as Parameters<typeof migrate>[0], migrations);

    // Beim Schließen/Wechseln des Tabs sofort speichern
    const flush = () => saveTimer !== undefined && save();
    addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && flush());
    requestPersistentStorage();

    db = webDb;
    return db;
  })();
  return opening;
}
