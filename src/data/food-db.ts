/**
 * Zugriff auf die mitgelieferte Lebensmittel-Datenbank (siehe domain/food-db.ts).
 * - Grundnahrungsmittel und beliebte Produkte werden einmal geladen und im Speicher durchsucht.
 * - Barcodes: Es wird nur das passende kleine Teilstück geladen.
 * Im Web liegen die Dateien neben der App (und im Offline-Cache), auf dem Handy kommen sie von der Web-Adresse.
 */
import Constants from 'expo-constants';
import { Platform } from 'react-native';

import { indexBasic, indexProduct, type BasicRow, type IndexItem, type ProductRow } from '@/domain/food-db';

const SHARDS = 512; // muss zu scripts/food-data/build.py passen

function dbUrl(file: string): string {
  const base = Platform.OS === 'web' ? process.env.EXPO_BASE_URL : Constants.expoConfig?.extra?.webUrl;
  return `${String(base ?? '').replace(/\/+$/, '')}/fooddb/${file}`;
}

async function load<T>(file: string): Promise<T> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 20_000);
  try {
    const res = await fetch(dbUrl(file), { signal: ctrl.signal });
    if (!res.ok) throw new Error(`${file}: ${res.status}`);
    return (await res.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

/** Merkt sich das Ergebnis, aber keinen Fehlschlag (z. B. offline). */
function once<T>(fn: () => Promise<T>): () => Promise<T> {
  let p: Promise<T> | null = null;
  return () => {
    p ??= fn().catch((e) => {
      p = null;
      throw e;
    });
    return p;
  };
}

/** In Häppchen indizieren, damit die Oberfläche flüssig bleibt. */
async function indexAll<R>(rows: R[], fn: (r: R, i: number) => IndexItem<R>): Promise<IndexItem<R>[]> {
  const out: IndexItem<R>[] = [];
  for (let i = 0; i < rows.length; i++) {
    out.push(fn(rows[i], i));
    if (i % 4000 === 3999) await new Promise((r) => setTimeout(r, 0));
  }
  return out;
}

export interface BasicsDb {
  items: IndexItem<BasicRow>[];
  staples: number;
}

export const loadBasics = once(async (): Promise<BasicsDb> => {
  const d = await load<{ staples: number; foods: BasicRow[] }>('basics.json');
  return { staples: d.staples, items: await indexAll(d.foods, (r, i) => indexBasic(r, i, d.staples)) };
});

export const loadPopular = once(async () => indexAll(await load<ProductRow[]>('popular.json'), indexProduct));

/** Produkt aus der mitgelieferten Datenbank; null = nicht enthalten, Fehler = Teilstück nicht ladbar. */
export async function findBundledProduct(code: string): Promise<ProductRow | null> {
  const rows = await load<ProductRow[]>(`b/${Number(code) % SHARDS}.json`);
  return rows.find((r) => r[0] === code) ?? null;
}
