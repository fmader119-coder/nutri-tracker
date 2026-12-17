/**
 * Web: Die komplette SQLite-Datei wird als Byte-Array in IndexedDB abgelegt.
 * Für ein Ernährungstagebuch (wenige MB) ist das schnell genug und läuft in allen
 * aktuellen Browsern inkl. Safari auf dem iPhone – ohne SharedArrayBuffer/Sonder-Header.
 */
const DB_NAME = 'nutritrack';
const STORE = 'files';
const KEY = 'nutri.db';

function openIdb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function loadDatabaseFile(): Promise<Uint8Array | null> {
  const idb = await openIdb();
  return new Promise((resolve, reject) => {
    const req = idb.transaction(STORE, 'readonly').objectStore(STORE).get(KEY);
    req.onsuccess = () => resolve(req.result ? new Uint8Array(req.result as ArrayBuffer) : null);
    req.onerror = () => reject(req.error);
  });
}

export async function saveDatabaseFile(bytes: Uint8Array): Promise<void> {
  const idb = await openIdb();
  await new Promise<void>((resolve, reject) => {
    const tx = idb.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put(bytes, KEY);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

/** Bittet den Browser, die Daten nicht automatisch zu löschen (v. a. Safari). */
export function requestPersistentStorage(): void {
  navigator.storage?.persist?.().catch(() => undefined);
}
