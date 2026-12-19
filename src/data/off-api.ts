/**
 * Open Food Facts (offene Produktdatenbank, > 3 Mio. Produkte, ODbL).
 * Produktabruf per Barcode (API v2) und Volltextsuche (search.openfoodfacts.org).
 */
import { mapOffProduct, OFF_FIELDS, type MappedFood, type OffProduct } from '@/domain/openfoodfacts';

const PRODUCT_URL = 'https://world.openfoodfacts.org/api/v2/product/';
const SEARCH_URL = 'https://search.openfoodfacts.org/search';
const TIMEOUT_MS = 10_000;

export class OffError extends Error {}

async function getJson(url: string, signal?: AbortSignal): Promise<unknown> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  signal?.addEventListener('abort', () => ctrl.abort());
  try {
    const res = await fetch(url, { signal: ctrl.signal, headers: { Accept: 'application/json' } });
    if (res.status === 404) return null;
    if (!res.ok) throw new OffError(`Produktdatenbank antwortet nicht (${res.status}).`);
    return await res.json();
  } catch (e) {
    if (e instanceof OffError) throw e;
    if (signal?.aborted) throw e;
    throw new OffError('Keine Verbindung zur Produktdatenbank (offline?).');
  } finally {
    clearTimeout(timer);
  }
}

export type BarcodeLookup =
  | { status: 'found'; food: MappedFood }
  /** Produkt existiert, aber ohne Kalorienangabe */
  | { status: 'incomplete'; name: string | null; brand: string | null }
  | { status: 'not_found' };

export async function fetchProductByBarcode(code: string): Promise<BarcodeLookup> {
  const json = (await getJson(`${PRODUCT_URL}${code}.json?fields=${OFF_FIELDS.join(',')}`)) as {
    status?: number;
    product?: OffProduct;
  } | null;
  if (!json || json.status !== 1 || !json.product) return { status: 'not_found' };
  const food = mapOffProduct({ ...json.product, code: json.product.code ?? code });
  if (food) return { status: 'found', food };
  const p = json.product;
  return {
    status: 'incomplete',
    name: (p.product_name_de || p.product_name || '').trim() || null,
    brand: p.brands?.split(',')[0]?.trim() || null,
  };
}

type SearchHit = Omit<OffProduct, 'brands'> & { brands?: string | string[] };

/** Volltextsuche; liefert nur Produkte mit Kalorienangabe. */
export async function searchOff(query: string, signal?: AbortSignal): Promise<MappedFood[]> {
  const q = query.trim();
  if (q.length < 3) return [];
  const params = new URLSearchParams({
    q,
    langs: 'de,en',
    page_size: '25',
    fields: OFF_FIELDS.join(','),
  });
  const json = (await getJson(`${SEARCH_URL}?${params}`, signal)) as { hits?: SearchHit[] } | null;
  const out: MappedFood[] = [];
  for (const hit of json?.hits ?? []) {
    const brands = Array.isArray(hit.brands) ? hit.brands.join(',') : hit.brands;
    const food = mapOffProduct({ ...hit, brands });
    if (food) out.push(food);
  }
  return out;
}
