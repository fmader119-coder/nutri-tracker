/**
 * Plattformunabhängige Änderungsverfolgung für reaktive Abfragen.
 *
 * - Native: expo-sqlite meldet Änderungen per Update-Hook (siehe client.ts)
 * - Web: der sql.js-Wrapper erkennt schreibende SQL-Befehle (siehe client.web.ts)
 *
 * Jede Tabelle hat einen Versionszähler; Hooks abonnieren die Tabellen, die sie lesen.
 */

type Listener = (tables: ReadonlySet<string>) => void;

const versions = new Map<string, number>();
const listeners = new Set<Listener>();

export function notifyTablesChanged(tables: Iterable<string>): void {
  const changed = new Set(tables);
  if (changed.size === 0) return;
  for (const t of changed) versions.set(t, (versions.get(t) ?? 0) + 1);
  for (const l of listeners) l(changed);
}

export function subscribeTables(tables: readonly string[], onChange: () => void): () => void {
  const listener: Listener = (changed) => {
    if (tables.some((t) => changed.has(t))) onChange();
  };
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Summe der Tabellenversionen – ändert sich genau dann, wenn eine der Tabellen geschrieben wurde. */
export function tablesVersion(tables: readonly string[]): number {
  return tables.reduce((sum, t) => sum + (versions.get(t) ?? 0), 0);
}

const WRITE_RE = /^\s*(?:insert\s+(?:or\s+\w+\s+)?into|replace\s+into|update(?:\s+or\s+\w+)?|delete\s+from)\s+[`"[]?(\w+)/i;
const DDL_RE = /^\s*(?:create|drop|alter)\s/i;

/** Welche Tabelle schreibt dieser SQL-Befehl? `'*'` bei Schemaänderungen, `null` bei Lesezugriffen. */
export function writtenTable(sql: string): string | null {
  const m = WRITE_RE.exec(sql);
  if (m) return m[1];
  return DDL_RE.test(sql) ? '*' : null;
}
