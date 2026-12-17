import { getTableName, type Table } from 'drizzle-orm';
import { useCallback, useMemo, useSyncExternalStore } from 'react';

import { subscribeTables, tablesVersion } from './changes';

/**
 * Reaktive, synchrone Abfrage: liefert schon beim ersten Render Daten und
 * rechnet neu, sobald eine der gelesenen Tabellen geschrieben wurde.
 * Funktioniert identisch auf iOS, Android (expo-sqlite) und im Web (sql.js).
 *
 * @example const rows = useLiveQuery(() => profilesQuery(db).all(), [goalProfiles]);
 */
export function useLiveQuery<T>(run: () => T, tables: readonly Table[]): T {
  'use no memo';
  const names = tables.map((t) => getTableName(t));
  const key = names.join('|');
  const subscribe = useCallback(
    (onChange: () => void) => subscribeTables(key.split('|'), onChange),
    [key],
  );
  const version = useSyncExternalStore(subscribe, () => tablesVersion(key.split('|')));
  // eslint-disable-next-line react-hooks/exhaustive-deps -- `version` erzwingt die Neuberechnung nach Schreibzugriffen
  return useMemo(() => run(), [run, version]);
}
