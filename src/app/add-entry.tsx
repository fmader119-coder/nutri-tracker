import { router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useDeferredValue, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
  type ScrollViewInstance,
} from 'react-native';

import { BarcodeScanner } from '@/components/barcode-scanner';
import { FoodList, type FoodListItem } from '@/components/food-list';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { ScreenTransition } from '@/components/ui/screen-transition';
import { Banner, Button, Section, Separator } from '@/components/ui/primitives';
import { MaxContentWidth, Spacing } from '@/constants/theme';
import { findFoodByBarcode, recentFoodsQuery, searchLocalFoods, upsertFood } from '@/data/foods';
import { findBundledProduct } from '@/data/food-db';
import { fetchProductByBarcode } from '@/data/off-api';
import { db } from '@/db/client';
import { useLiveQuery } from '@/db/live';
import { foods, type FoodRow } from '@/db/schema';
import { normalizeBarcode, type ScannedFormat } from '@/domain/barcode';
import { todayKey } from '@/domain/dates';
import { MEAL_LABEL_DE, type Meal } from '@/domain/diary';
import { basicToFood, FOOD_CATEGORIES, productToFood, type FoodCategoryId } from '@/domain/food-db';
import type { MappedFood } from '@/domain/openfoodfacts';
import { useFoodSearch } from '@/hooks/use-food-search';
import { useTheme } from '@/hooks/use-theme';

type ScanState =
  | { kind: 'idle' }
  | { kind: 'looking'; code: string }
  | { kind: 'error'; code: string; message: string };

/** Selbst gedruckte Codes im Geschäft (Waage, Feinkost) beginnen mit 2 und stehen in keiner Datenbank. */
const isStoreCode = (code: string) => code.length === 13 && code.startsWith('2');

/**
 * Lebensmittel zu einer Mahlzeit hinzufügen: suchen, scannen oder in Kategorien stöbern.
 * Beim Suchen und Stöbern macht der Scanner Platz für die Treffer.
 */
export default function AddEntryScreen() {
  const params = useLocalSearchParams<{ date?: string; meal?: Meal }>();
  const date = params.date ?? todayKey();
  const meal = params.meal ?? 'snack';
  const theme = useTheme();
  const [scan, setScan] = useState<ScanState>({ kind: 'idle' });
  const [scannerOn, setScannerOn] = useState(true);
  const [manualCode, setManualCode] = useState('');
  const [query, setQuery] = useState('');
  const [focused, setFocused] = useState(false);
  const scroll = useRef<ScrollViewInstance>(null);
  const [category, setCategory] = useState<FoodCategoryId | null>(null);
  /** Abschnitte, die ausgeklappt sind, mit der Zahl der gezeigten Treffer */
  const [shown, setShown] = useState<Record<string, number>>({});

  const deferred = useDeferredValue(query);
  const q = deferred.trim();
  const search = useFoodSearch(deferred, category);
  const recent = useLiveQuery(() => recentFoodsQuery(db, 10).all(), [foods]);
  const own = q && !category ? searchLocalFoods(db, q, 30).filter((f) => f.useCount > 0 || f.source === 'user') : [];
  const browsing = !!q || !!category;

  // Zurück auf diesem Bildschirm → Scanner wieder scharf
  useFocusEffect(
    useCallback(() => {
      setScannerOn(true);
      setScan({ kind: 'idle' });
      return () => setScannerOn(false);
    }, []),
  );

  const openFood = (food: FoodRow) => router.push({ pathname: '/food/[id]', params: { id: food.id, date, meal } });

  const openNew = (extra: { barcode?: string; name?: string; brand?: string }) =>
    router.push({
      pathname: '/food-new',
      params: { date, meal, ...Object.fromEntries(Object.entries(extra).filter(([, v]) => v)) },
    });

  const lookup = async (raw: string, format: ScannedFormat = 'unknown') => {
    const n = normalizeBarcode(raw, format);
    if (!n.ok) {
      setScan({
        kind: 'error',
        code: raw,
        message:
          n.reason === 'checksum'
            ? 'Barcode falsch gelesen – bitte nochmal scannen.'
            : 'Das ist kein Lebensmittel-Barcode.',
      });
      return;
    }
    const cached = findFoodByBarcode(db, n.code);
    if (cached) return openFood(cached);
    setScan({ kind: 'looking', code: n.code });
    // Erst die mitgelieferte Datenbank (schnell, stabil), dann live bei Open Food Facts
    const bundled = await findBundledProduct(n.code).catch(() => null);
    if (bundled) return openFood(upsertFood(db, productToFood(bundled)));
    try {
      const res = await fetchProductByBarcode(n.code);
      if (res.status === 'found') return openFood(upsertFood(db, res.food));
      if (res.status === 'not_found' && isStoreCode(n.code)) {
        return setScan({
          kind: 'error',
          code: n.code,
          message:
            'Das ist ein Etikett aus dem Geschäft (z. B. von der Waage). Suche das Lebensmittel bitte nach Namen.',
        });
      }
      openNew({
        barcode: n.code,
        name: res.status === 'incomplete' ? (res.name ?? undefined) : undefined,
        brand: res.status === 'incomplete' ? (res.brand ?? undefined) : undefined,
      });
    } catch (e) {
      setScan({ kind: 'error', code: n.code, message: (e as Error).message });
    }
  };

  const openMapped = (food: MappedFood) => openFood(upsertFood(db, food));
  const localItem = (f: FoodRow): FoodListItem => ({
    key: f.id,
    name: f.name,
    brand: f.brand,
    kcal: f.per100.energyKcal,
    unit: f.baseUnit,
    onPress: () => openFood(f),
  });
  const mappedItem = (f: MappedFood): FoodListItem => ({
    key: `${f.source}-${f.sourceId}`,
    name: f.name,
    brand: f.brand,
    kcal: f.per100.energyKcal,
    unit: f.baseUnit,
    onPress: () => openMapped(f),
  });

  // Was schon weiter oben steht, nicht doppelt zeigen
  const seen = new Set(own.map((f) => f.sourceId));
  const fresh = (f: MappedFood) => !seen.has(f.sourceId) && !!seen.add(f.sourceId);
  const activeCategory = FOOD_CATEGORIES.find((c) => c.id === category);
  const groups = [
    { id: 'own', title: 'Schon verwendet', first: 5, items: own.map(localItem) },
    {
      id: 'basics',
      title: activeCategory?.label ?? 'Grundnahrungsmittel & Gerichte',
      first: category ? 30 : 8,
      items: search.basicHits.map(basicToFood).filter(fresh).map(mappedItem),
    },
    {
      id: 'products',
      title: 'Markenprodukte',
      first: 12,
      items: search.productHits.map(productToFood).filter(fresh).map(mappedItem),
    },
    { id: 'online', title: 'Online gefunden', first: 10, items: search.onlineHits.filter(fresh).map(mappedItem) },
  ].filter((g) => g.items.length);

  const changeSearch = (text: string) => {
    setQuery(text);
    setShown({});
  };
  const changeCategory = (id: FoodCategoryId | null) => {
    setCategory(id);
    setShown({});
    scroll.current?.scrollTo({ y: 0, animated: false });
  };

  return (
    <ThemedView style={styles.flex}>
      <Stack.Screen options={{ title: `${MEAL_LABEL_DE[meal]} hinzufügen` }} />
      <ScreenTransition kind="modal">
        <ScrollView ref={scroll} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <View
            style={[
              styles.search,
              { backgroundColor: theme.backgroundElement, borderColor: focused ? theme.accent : theme.cardBorder },
            ]}>
            <TextInput
              onFocus={() => setFocused(true)}
              onBlur={() => setFocused(false)}
              value={query}
              onChangeText={changeSearch}
              placeholder={activeCategory ? `In „${activeCategory.label}“ suchen` : 'Lebensmittel oder Marke suchen'}
              placeholderTextColor={theme.textSecondary}
              nativeID="nt-search"
              accessibilityLabel="Lebensmittel suchen"
              autoCorrect={false}
              returnKeyType="search"
              style={[styles.searchInput, { color: theme.text }]}
            />
            {q && search.loading ? <ActivityIndicator color={theme.accent} /> : null}
            {browsing ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Suche beenden"
                hitSlop={8}
                onPress={() => {
                  changeSearch('');
                  changeCategory(null);
                }}
                style={[styles.clear, { backgroundColor: theme.fill }]}>
                <ThemedText style={[styles.clearLabel, { color: theme.textSecondary }]}>✕</ThemedText>
              </Pressable>
            ) : null}
          </View>

          {browsing ? null : (
            <>
              <View style={styles.scannerWrap}>
                <BarcodeScanner
                  active={scannerOn}
                  paused={scan.kind !== 'idle'}
                  onScan={(code, format) => lookup(code, format)}
                />
                {scan.kind === 'looking' ? (
                  <View style={[styles.overlay, { backgroundColor: 'rgba(0,0,0,0.55)' }]}>
                    <ActivityIndicator color="#fff" />
                    <ThemedText type="smallBold" style={styles.overlayText}>
                      Suche {scan.code} …
                    </ThemedText>
                  </View>
                ) : null}
              </View>

              {scan.kind === 'error' ? (
                <View style={styles.errorBox}>
                  <Banner>{scan.message}</Banner>
                  <View style={styles.row}>
                    <View style={styles.flex}>
                      <Button title="Nochmal" variant="secondary" compact onPress={() => setScan({ kind: 'idle' })} />
                    </View>
                    <View style={styles.flex}>
                      <Button
                        title="Produkt anlegen"
                        variant="secondary"
                        compact
                        onPress={() => openNew({ barcode: scan.code })}
                      />
                    </View>
                  </View>
                </View>
              ) : null}

              <View style={styles.codeRow}>
                <TextInput
                  value={manualCode}
                  onChangeText={(t) => setManualCode(t.replace(/\D/g, ''))}
                  placeholder="Barcode eintippen"
                  placeholderTextColor={theme.textSecondary}
                  keyboardType="number-pad"
                  inputMode="numeric"
                  accessibilityLabel="Barcode eintippen"
                  onSubmitEditing={() => manualCode && lookup(manualCode)}
                  style={[styles.codeInput, { color: theme.text, backgroundColor: theme.fill }]}
                />
                <Button title="Suchen" compact disabled={manualCode.length < 8} onPress={() => lookup(manualCode)} />
              </View>
            </>
          )}

          {browsing
            ? groups.map((g) => {
                const n = shown[g.id] ?? g.first;
                return (
                  <FoodList
                    key={g.id}
                    title={g.title}
                    items={g.items.slice(0, n)}
                    onMore={g.items.length > n ? () => setShown({ ...shown, [g.id]: n + 40 }) : undefined}
                  />
                );
              })
            : null}
          {browsing && !groups.length ? (
            <ThemedText themeColor="textSecondary" style={styles.empty}>
              {search.loading ? 'Suche …' : 'Nichts gefunden. Versuche ein kürzeres Wort oder lege das Produkt an.'}
            </ThemedText>
          ) : null}
          {browsing && search.failed ? (
            <Banner>Die Lebensmittel-Datenbank konnte nicht vollständig geladen werden. Bist du offline?</Banner>
          ) : null}
          {browsing && search.onlineError ? (
            <ThemedText type="footnote" themeColor="textSecondary" style={styles.note}>
              {`Online-Suche: ${search.onlineError}`}
            </ThemedText>
          ) : null}

          {!browsing && recent.length ? <FoodList title="Zuletzt verwendet" items={recent.map(localItem)} /> : null}

          {!browsing ? (
            <View style={styles.categories}>
              {FOOD_CATEGORIES.map((c) => (
                <Pressable
                  key={c.id}
                  accessibilityRole="button"
                  accessibilityLabel={`Kategorie ${c.label}`}
                  onPress={() => changeCategory(c.id)}
                  style={({ pressed }) => [
                    styles.category,
                    {
                      backgroundColor: theme.backgroundElement,
                      borderColor: theme.cardBorder,
                      opacity: pressed ? 0.7 : 1,
                    },
                  ]}>
                  <ThemedText style={styles.categoryEmoji}>{c.emoji}</ThemedText>
                  <ThemedText type="small" style={styles.flex} numberOfLines={2}>
                    {c.label}
                  </ThemedText>
                </Pressable>
              ))}
            </View>
          ) : null}

          <Section title="Nicht gefunden?" style={styles.list}>
            <Pressable
              accessibilityRole="button"
              onPress={() => openNew({})}
              style={({ pressed }) => [styles.item, { backgroundColor: pressed ? theme.fill : 'transparent' }]}>
              <ThemedText type="headline" style={[styles.flex, { color: theme.accentText }]}>
                Neues Produkt anlegen
              </ThemedText>
              <ThemedText style={{ color: theme.textSecondary }}>›</ThemedText>
            </Pressable>
            <Separator inset={Spacing.three} />
            <Pressable
              accessibilityRole="button"
              onPress={() => router.push({ pathname: '/quick-entry', params: { date, meal } })}
              style={({ pressed }) => [styles.item, { backgroundColor: pressed ? theme.fill : 'transparent' }]}>
              <ThemedText type="headline" style={[styles.flex, { color: theme.accentText }]}>
                Selbst eintragen (nur kcal/Makros)
              </ThemedText>
              <ThemedText style={{ color: theme.textSecondary }}>›</ThemedText>
            </Pressable>
          </Section>

          <ThemedText type="footnote" themeColor="textSecondary" style={styles.note}>
            Daten: Bundeslebensmittelschlüssel 4.0 (Max Rubner-Institut, CC BY 4.0, Brennwert berechnet) und Open Food
            Facts (ODbL).
          </ThemedText>
        </ScrollView>
      </ScreenTransition>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  tabular: { fontVariant: ['tabular-nums'] },
  content: {
    padding: Spacing.three,
    gap: Spacing.three,
    paddingBottom: Spacing.six,
    width: '100%',
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
  },
  scannerWrap: { position: 'relative' },
  overlay: {
    position: 'absolute',
    inset: 0,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  overlayText: { color: '#fff' },
  errorBox: { gap: Spacing.two },
  row: { flexDirection: 'row', gap: Spacing.two },
  codeRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  codeInput: { flex: 1, minWidth: 0, minHeight: 46, fontSize: 17, borderRadius: 12, paddingHorizontal: 12 },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 18,
    borderWidth: 1,
    paddingLeft: Spacing.three,
    paddingRight: 10,
    gap: 8,
  },
  searchInput: { flex: 1, minWidth: 0, minHeight: 50, fontSize: 17 },
  clear: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  clearLabel: { fontSize: 12, lineHeight: 14, fontWeight: 600 },
  categories: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  category: {
    flexGrow: 1,
    flexBasis: '47%',
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 58,
    paddingHorizontal: 14,
    borderRadius: 18,
    borderWidth: 1,
  },
  categoryEmoji: { fontSize: 22, lineHeight: 28 },
  note: { paddingHorizontal: Spacing.three },
  list: { paddingVertical: 4, paddingHorizontal: 0, gap: 0, overflow: 'hidden' },
  empty: { paddingHorizontal: Spacing.three },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: Spacing.three,
    paddingVertical: 10,
    minHeight: 54,
  },
});
