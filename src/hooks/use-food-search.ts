import { useEffect, useMemo, useState } from 'react';

import { loadBasics, loadPopular, type BasicsDb } from '@/data/food-db';
import { searchOff } from '@/data/off-api';
import { FOOD_CATEGORIES, searchIndex, type FoodCategoryId, type IndexItem, type ProductRow } from '@/domain/food-db';
import type { MappedFood } from '@/domain/openfoodfacts';

const LIMIT = 60;

/** Suche in der mitgelieferten Datenbank (sofort, offline) und ergänzend online bei Open Food Facts. */
export function useFoodSearch(query: string, category: FoodCategoryId | null) {
  const [basics, setBasics] = useState<BasicsDb | null>(null);
  const [popular, setPopular] = useState<IndexItem<ProductRow>[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [online, setOnline] = useState<{ q: string; items: MappedFood[]; error?: string; done: boolean }>({
    q: '',
    items: [],
    done: true,
  });
  const q = query.trim();

  useEffect(() => {
    let alive = true;
    const fail = () => alive && setFailed(true);
    loadBasics().then((d) => alive && setBasics(d), fail);
    loadPopular().then((d) => alive && setPopular(d), fail);
    return () => {
      alive = false;
    };
  }, []);

  const basicHits = useMemo(() => {
    if (!basics) return [];
    const groups: string | undefined = FOOD_CATEGORIES.find((c) => c.id === category)?.groups;
    const pool = groups ? basics.items.filter((it) => groups.includes(it.row[2])) : basics.items;
    if (q) return searchIndex(pool, q, LIMIT);
    return groups ? pool.map((it) => it.row) : [];
  }, [basics, category, q]);

  const productHits = useMemo(
    () => (popular && q && !category ? searchIndex(popular, q, LIMIT) : []),
    [popular, q, category],
  );

  // Online-Suche mit kurzer Verzögerung beim Tippen
  useEffect(() => {
    if (q.length < 3 || category) return;
    const ctrl = new AbortController();
    const timer = setTimeout(() => {
      setOnline({ q, items: [], done: false });
      searchOff(q, ctrl.signal).then(
        (items) => !ctrl.signal.aborted && setOnline({ q, items, done: true }),
        (e) => !ctrl.signal.aborted && setOnline({ q, items: [], done: true, error: (e as Error).message }),
      );
    }, 600);
    return () => {
      clearTimeout(timer);
      ctrl.abort();
    };
  }, [q, category]);

  const current = !category && online.q === q;
  return {
    basicHits,
    productHits,
    onlineHits: current ? online.items : [],
    onlineError: current ? online.error : undefined,
    /** Es kommen noch Treffer nach */
    loading: (!failed && (!basics || !popular)) || (!category && q.length >= 3 && (!current || !online.done)),
    failed,
  };
}
