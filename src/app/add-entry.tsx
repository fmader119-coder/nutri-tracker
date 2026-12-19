import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';

import { BarcodeScanner } from '@/components/barcode-scanner';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { ScreenTransition } from '@/components/ui/screen-transition';
import { Banner, Button, formatNumber, Section, Segmented, Separator } from '@/components/ui/primitives';
import { MaxContentWidth, Spacing } from '@/constants/theme';
import { findFoodByBarcode, recentFoodsQuery, searchLocalFoods, upsertOffFood } from '@/data/foods';
import { fetchProductByBarcode, OffError, searchOff } from '@/data/off-api';
import { db } from '@/db/client';
import { useLiveQuery } from '@/db/live';
import { foods, type FoodRow } from '@/db/schema';
import { normalizeBarcode, type ScannedFormat } from '@/domain/barcode';
import { todayKey } from '@/domain/dates';
import { MEALS, type Meal } from '@/domain/diary';
import type { MappedFood } from '@/domain/openfoodfacts';
import { useTheme } from '@/hooks/use-theme';

const MEAL_SHORT: Record<Meal, string> = { breakfast: 'Frühstück', lunch: 'Mittag', dinner: 'Abend', snack: 'Snack' };
const MEAL_OPTIONS = MEALS.map((m) => ({ value: m, label: MEAL_SHORT[m] }));

type ScanState =
  | { kind: 'idle' }
  | { kind: 'looking'; code: string }
  | { kind: 'error'; code: string; message: string };

type Row = {
  key: string;
  name: string;
  brand: string | null;
  kcal: number | undefined;
  local?: FoodRow;
  remote?: MappedFood;
};

/**
 * Eintrag hinzufügen: Der Barcode-Scanner startet sofort. Darunter Suche (lokal + Open Food Facts),
 * zuletzt verwendete Lebensmittel und als Ausnahme „Selbst eintragen“.
 */
export default function AddEntryScreen() {
  const params = useLocalSearchParams<{ date?: string; meal?: Meal }>();
  const date = params.date ?? todayKey();
  const theme = useTheme();
  const [meal, setMeal] = useState<Meal>(params.meal ?? 'snack');
  const [scan, setScan] = useState<ScanState>({ kind: 'idle' });
  const [scannerOn, setScannerOn] = useState(true);
  const [manualCode, setManualCode] = useState('');
  const [query, setQuery] = useState('');
  const [remote, setRemote] = useState<{ q: string; items: MappedFood[]; error?: string; loading: boolean }>({
    q: '',
    items: [],
    loading: false,
  });
  const abortRef = useRef<AbortController | null>(null);

  const recent = useLiveQuery(() => recentFoodsQuery(db).all(), [foods]);
  const local = query.trim() ? searchLocalFoods(db, query, 15) : [];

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
    try {
      const res = await fetchProductByBarcode(n.code);
      if (res.status === 'found') return openFood(upsertOffFood(db, res.food));
      openNew({
        barcode: n.code,
        name: res.status === 'incomplete' ? (res.name ?? undefined) : undefined,
        brand: res.status === 'incomplete' ? (res.brand ?? undefined) : undefined,
      });
    } catch (e) {
      setScan({ kind: 'error', code: n.code, message: e instanceof OffError ? e.message : (e as Error).message });
    }
  };

  // Online-Suche mit kurzer Verzögerung beim Tippen
  useEffect(() => {
    const q = query.trim();
    abortRef.current?.abort();
    if (q.length < 3) return;
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    const timer = setTimeout(() => {
      setRemote({ q, items: [], loading: true });
      searchOff(q, ctrl.signal)
        .then((items) => !ctrl.signal.aborted && setRemote({ q, items, loading: false }))
        .catch((e) => !ctrl.signal.aborted && setRemote({ q, items: [], loading: false, error: (e as Error).message }));
    }, 600);
    return () => {
      clearTimeout(timer);
      ctrl.abort();
    };
  }, [query]);

  const rows: Row[] = query.trim()
    ? [
        ...local.map((f) => ({ key: f.id, name: f.name, brand: f.brand, kcal: f.per100.energyKcal, local: f })),
        ...(remote.q === query.trim() ? remote.items : [])
          .filter((r) => !local.some((l) => l.barcode === r.barcode))
          .map((r) => ({
            key: `off-${r.barcode}`,
            name: r.name,
            brand: r.brand,
            kcal: r.per100.energyKcal,
            remote: r,
          })),
      ]
    : recent.map((f) => ({ key: f.id, name: f.name, brand: f.brand, kcal: f.per100.energyKcal, local: f }));

  const pick = (row: Row) => openFood(row.local ?? upsertOffFood(db, row.remote!));

  return (
    <ThemedView style={styles.flex}>
      <ScreenTransition kind="modal">
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <Segmented options={MEAL_OPTIONS} value={meal} onChange={setMeal} />

          <View style={styles.scannerWrap}>
            <BarcodeScanner
              paused={!scannerOn || scan.kind === 'looking'}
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

          <View style={[styles.search, { backgroundColor: theme.fill }]}>
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder="Lebensmittel suchen"
              placeholderTextColor={theme.textSecondary}
              accessibilityLabel="Lebensmittel suchen"
              autoCorrect={false}
              style={[styles.searchInput, { color: theme.text }]}
            />
            {remote.loading ? <ActivityIndicator /> : null}
          </View>

          <Section
            title={query.trim() ? 'Ergebnisse' : 'Zuletzt verwendet'}
            style={styles.list}
            footer={
              query.trim()
                ? remote.error
                  ? `Online-Suche: ${remote.error}`
                  : 'Daten von Open Food Facts (offene Datenbank, ODbL). Werte je 100 g/ml.'
                : undefined
            }>
            {rows.length === 0 ? (
              <ThemedText themeColor="textSecondary" style={styles.empty}>
                {query.trim()
                  ? remote.loading || query.trim().length < 3
                    ? 'Suche …'
                    : 'Nichts gefunden.'
                  : 'Noch nichts eingetragen – scanne dein erstes Produkt.'}
              </ThemedText>
            ) : null}
            {rows.map((r, i) => (
              <View key={r.key}>
                {i > 0 ? <Separator inset={Spacing.three} /> : null}
                <Pressable
                  accessibilityRole="button"
                  onPress={() => pick(r)}
                  style={({ pressed }) => [styles.item, { backgroundColor: pressed ? theme.fill : 'transparent' }]}>
                  <View style={styles.flex}>
                    <ThemedText type="headline" numberOfLines={1}>
                      {r.name}
                    </ThemedText>
                    {r.brand ? (
                      <ThemedText type="footnote" themeColor="textSecondary" numberOfLines={1}>
                        {r.brand}
                      </ThemedText>
                    ) : null}
                  </View>
                  <ThemedText type="footnote" themeColor="textSecondary" style={styles.tabular}>
                    {r.kcal != null ? `${formatNumber(r.kcal)} kcal` : ''}
                  </ThemedText>
                </Pressable>
              </View>
            ))}
          </Section>

          <Section title="Ausnahmen" style={styles.list}>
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
  search: { flexDirection: 'row', alignItems: 'center', borderRadius: 12, paddingHorizontal: 12, gap: 8 },
  searchInput: { flex: 1, minWidth: 0, minHeight: 46, fontSize: 17 },
  list: { paddingVertical: 6, paddingHorizontal: 0, gap: 0, overflow: 'hidden' },
  empty: { padding: Spacing.three },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: Spacing.three,
    paddingVertical: 10,
    minHeight: 54,
  },
});
