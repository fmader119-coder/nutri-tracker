import { router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useDeferredValue, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
  type ScrollViewInstance,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Path } from 'react-native-svg';

import { useAi } from '@/ai';
import { AddIcon, type AddIconName } from '@/components/add-icons';
import { CategoryGrid } from '@/components/category-grid';
import { FoodList, type FoodListItem } from '@/components/food-list';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Banner, Button, formatNumber } from '@/components/ui/primitives';
import { ScreenTransition } from '@/components/ui/screen-transition';
import { Select } from '@/components/ui/select';
import { MaxContentWidth, Spacing } from '@/constants/theme';
import {
  addTo,
  countTemplateUse,
  earlierMeals,
  editMealTemplate,
  listMealTemplates,
  parseDraft,
  removeFrom,
  startMealTemplate,
} from '@/data/collections';
import {
  pickFoods,
  pickFor,
  searchLocalFoods,
  toSearchText,
  upsertFood,
  usageByFood,
  type FoodSort,
} from '@/data/foods';
import { db } from '@/db/client';
import type { FoodRow } from '@/db/schema';
import { formatDayLabel, todayKey, type DateKey } from '@/domain/dates';
import {
  defaultPortion,
  formatAmount,
  MEAL_LABEL_DE,
  sumItems,
  toItem,
  type FoodItem,
  type Meal,
  type Portion,
} from '@/domain/diary';
import { basicToFood, FOOD_CATEGORIES, productToFood, type FoodCategoryId } from '@/domain/food-db';
import type { MappedFood } from '@/domain/openfoodfacts';
import { goBack, useAddTarget } from '@/hooks/use-add-target';
import { useDay } from '@/hooks/use-day';
import { useFoodSearch } from '@/hooks/use-food-search';
import { useTheme } from '@/hooks/use-theme';
import { useLocalValue } from '@/hooks/use-training';
import { pickLabelImage } from '@/lib/pick-image';
import { setPendingPhoto } from '@/lib/pending-photo';

const KINDS = [
  { value: 'foods', label: 'Lebensmittel' },
  { value: 'recipes', label: 'Rezepte' },
  { value: 'meals', label: 'Mahlzeiten' },
] as const;
type Kind = (typeof KINDS)[number]['value'];

const SORTS: { value: FoodSort; label: string }[] = [
  { value: 'frequent', label: 'Häufig' },
  { value: 'recent', label: 'Zuletzt' },
  { value: 'own', label: 'Eigene' },
];

/** Listen einmal beim Öffnen bzw. Zurückkommen laden, damit beim Eintragen nichts verrutscht. */
function loadLists(o: { kind: Kind; sort: FoodSort; meal: Meal; date: DateKey; visit: number }) {
  if (o.kind === 'meals') {
    return { picks: [], templates: listMealTemplates(db), earlier: earlierMeals(db, o.meal, o.date) };
  }
  const sort = o.kind === 'recipes' && o.sort === 'own' ? 'frequent' : o.sort;
  return {
    picks: pickFoods(db, { meal: o.meal, sort, recipes: o.kind === 'recipes', today: todayKey() }),
    templates: [],
    earlier: [],
  };
}

const keyOf = (f: { source: string; sourceId: string | null }) => `${f.source}-${f.sourceId}`;
const portionDetail = (item: FoodItem) => [item.brand, formatAmount(item)].filter(Boolean).join(' · ');
const names = (items: readonly FoodItem[]) => items.map((i) => i.name).join(', ');

/**
 * Lebensmittel zu einer Mahlzeit (oder zu einem Rezept) hinzufügen: oben Kamera, Barcode und Mehr,
 * darunter Suche und die gewohnten Lebensmittel mit der zuletzt gegessenen Menge.
 */
export default function AddEntryScreen() {
  const { target, params } = useAddTarget();
  const { date, meal, draft } = target;
  const extra = useLocalSearchParams<{ kind?: Kind; category?: FoodCategoryId }>();
  const kind = extra.kind ?? 'foods';
  const category = extra.category || null;
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const ai = useAi();
  const [query, setQuery] = useState('');
  const [focused, setFocused] = useState(false);
  const [sort, setSort] = useState<FoodSort>('frequent');
  const [visit, setVisit] = useState(0);
  const [error, setError] = useState<string | null>(null);
  /** Abschnitte, die ausgeklappt sind, mit der Zahl der gezeigten Treffer */
  const [shown, setShown] = useState<Record<string, number>>({});
  /** Auf diesem Bildschirm hinzugefügt: Zeile → IDs, um es zurückzunehmen */
  const [added, setAdded] = useState<Record<string, string[]>>({});
  const scroll = useRef<ScrollViewInstance>(null);

  useFocusEffect(useCallback(() => setVisit((n) => n + 1), []));

  // Was schon in der Mahlzeit bzw. im Rezept steckt
  const { entries } = useDay(date);
  const draftItems = parseDraft(useLocalValue('collectionDraft'))?.items ?? [];
  const current: { id: string; item: FoodItem }[] = draft
    ? draftItems.map((i) => ({ id: i.key, item: i }))
    : entries.filter((e) => e.meal === meal).map((e) => ({ id: e.id, item: e }));
  const currentKcal = sumItems(current.map((c) => c.item)).energyKcal ?? 0;
  const presentIds = new Set(current.map((c) => c.id));

  const deferred = useDeferredValue(query);
  const q = deferred.trim();
  const search = useFoodSearch(kind === 'foods' ? deferred : '', category);
  const lists = useMemo(() => loadLists({ kind, sort, meal, date, visit }), [kind, sort, meal, date, visit]);
  const own = useMemo(() => {
    if (!q || category) return [];
    const usage = usageByFood(db, meal, todayKey());
    return searchLocalFoods(db, q, 30)
      .filter((f) => f.useCount > 0 || f.source === 'user')
      .map((f) => pickFor(f, usage));
  }, [q, category, meal]);
  const browsing = kind === 'foods' && (!!q || !!category);

  const toggle = (key: string, items: () => FoodItem[], after?: () => void) => {
    setError(null);
    try {
      const ids = added[key]?.filter((id) => presentIds.has(id)) ?? [];
      if (ids.length) {
        removeFrom(db, target, ids);
        setAdded({ ...added, [key]: [] });
      } else {
        setAdded({ ...added, [key]: addTo(db, target, items()) });
        after?.();
      }
    } catch (e) {
      setError((e as Error).message);
    }
  };
  const isAdded = (key: string) => !!added[key]?.some((id) => presentIds.has(id));

  const openFood = (id: string) => router.push({ pathname: '/food/[id]', params: { id, ...params } });

  const foodItem = (f: FoodRow | MappedFood, portion: Portion, row: () => FoodRow): FoodListItem => {
    const key = keyOf(f);
    const item = toItem({ ...f, id: '' }, portion);
    return {
      key,
      name: f.name,
      detail: portionDetail(item),
      kcal: item.nutrients.energyKcal ?? 0,
      added: isAdded(key),
      onPress: () => openFood(row().id),
      onToggle: () => toggle(key, () => [toItem(row(), portion)]),
    };
  };
  const localItem = ({ food, portion }: { food: FoodRow; portion: Portion }) => foodItem(food, portion, () => food);
  const mappedItem = (f: MappedFood) => foodItem(f, defaultPortion(f), () => upsertFood(db, f));
  const mealItem = (
    key: string,
    name: string,
    items: FoodItem[],
    opts: { edit: () => void; use?: () => void },
  ): FoodListItem => ({
    key,
    name,
    detail: names(items),
    kcal: sumItems(items).energyKcal ?? 0,
    added: isAdded(key),
    // Im Rezept würde das Bearbeiten den angefangenen Entwurf überschreiben
    onPress: draft
      ? undefined
      : () => {
          opts.edit();
          router.push({ pathname: '/collection', params });
        },
    onToggle: () => toggle(key, () => items, opts.use),
  });

  const words = toSearchText(q).split(' ').filter(Boolean);
  const matches = (...text: string[]) => {
    const t = toSearchText(...text);
    return words.every((w) => t.includes(w));
  };

  // Was schon weiter oben steht, nicht doppelt zeigen
  const seen = new Set(own.map((p) => p.food.sourceId));
  const fresh = (f: MappedFood) => !seen.has(f.sourceId) && !!seen.add(f.sourceId);
  const activeCategory = FOOD_CATEGORIES.find((c) => c.id === category);
  const sortLabel = SORTS.find((s) => s.value === sort)!.label;
  const groups = (
    browsing
      ? [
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
        ]
      : kind === 'meals'
        ? [
            {
              id: 'templates',
              title: 'Gespeicherte Mahlzeiten',
              first: 20,
              items: lists.templates
                .filter((t) => matches(t.name, names(t.items)))
                .map((t) =>
                  mealItem(t.id, t.name, t.items, {
                    edit: () => editMealTemplate(db, t),
                    use: () => countTemplateUse(db, t.id),
                  }),
                ),
            },
            {
              id: 'earlier',
              title: `${MEAL_LABEL_DE[meal]} an früheren Tagen`,
              first: 10,
              items: lists.earlier
                .filter((d) => matches(names(d.items)))
                .map((d) =>
                  mealItem(`day-${d.date}`, formatDayLabel(d.date), d.items, {
                    edit: () => startMealTemplate(db, d.items),
                  }),
                ),
            },
          ]
        : [
            {
              id: 'picks',
              title: kind === 'recipes' ? 'Deine Rezepte' : sortLabel,
              first: 40,
              items: lists.picks.filter((p) => matches(p.food.name)).map(localItem),
            },
          ]
  ).filter((g) => g.items.length);

  const changeSearch = (text: string) => {
    setQuery(text);
    setShown({});
  };
  const change = (next: { kind?: Kind; category?: FoodCategoryId }) => {
    router.setParams({ kind: next.kind ?? 'foods', category: next.category ?? '' });
    setShown({});
    scroll.current?.scrollTo({ y: 0, animated: false });
  };

  const takePhoto = async () => {
    setError(null);
    setPendingPhoto(null);
    try {
      // Ohne KI-Schlüssel erklärt der nächste Bildschirm, was zu tun ist
      if (ai.provider) {
        const image = await pickLabelImage();
        if (!image) return;
        setPendingPhoto(image);
      }
      router.push({ pathname: '/photo-food', params });
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const title = draft ? 'Zutat hinzufügen' : MEAL_LABEL_DE[meal];
  const placeholder = activeCategory
    ? `In „${activeCategory.label}“ suchen`
    : kind === 'recipes'
      ? 'Rezept suchen'
      : kind === 'meals'
        ? 'Mahlzeit suchen'
        : 'Lebensmittel oder Marke suchen';

  return (
    <ThemedView style={styles.flex}>
      <Stack.Screen
        options={{
          title,
          headerRight: () => (
            <View
              accessible
              accessibilityLabel={`${current.length} eingetragen, ${Math.round(currentKcal)} Kilokalorien`}
              style={[styles.counter, { backgroundColor: theme.fill }]}>
              <View style={[styles.count, { backgroundColor: theme.accent }]}>
                <ThemedText type="smallBold" style={{ color: theme.onAccent }}>
                  {current.length}
                </ThemedText>
              </View>
              <ThemedText
                type="footnote"
                style={styles.tabular}>{`${formatNumber(Math.round(currentKcal))} kcal`}</ThemedText>
            </View>
          ),
        }}
      />
      <ScreenTransition kind="modal">
        <ScrollView ref={scroll} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <View style={styles.tiles}>
            <Tile icon="camera" label="Kamera" color={theme.phaseViolet} onPress={takePhoto} />
            <Tile
              icon="barcode"
              label="Barcode"
              color={theme.accentText}
              onPress={() => router.push({ pathname: '/scan', params })}
            />
            <Tile
              icon="more"
              label="Mehr"
              color={theme.phaseAmber}
              onPress={() => router.push({ pathname: '/add-more', params })}
            />
          </View>

          <View
            style={[
              styles.search,
              { backgroundColor: theme.backgroundElement, borderColor: focused ? theme.accent : theme.cardBorder },
            ]}>
            <Svg width={20} height={20} viewBox="0 0 20 20">
              <Circle cx={8.5} cy={8.5} r={5.5} stroke={theme.textSecondary} strokeWidth={2} fill="none" />
              <Path d="m13 13 4 4" stroke={theme.textSecondary} strokeWidth={2} strokeLinecap="round" />
            </Svg>
            <TextInput
              onFocus={() => setFocused(true)}
              onBlur={() => setFocused(false)}
              value={query}
              onChangeText={changeSearch}
              placeholder={placeholder}
              placeholderTextColor={theme.textSecondary}
              nativeID="nt-search"
              accessibilityLabel={placeholder}
              autoCorrect={false}
              returnKeyType="search"
              style={[styles.searchInput, { color: theme.text }]}
            />
            {kind === 'foods' && q && search.loading ? <ActivityIndicator color={theme.accent} /> : null}
            {query || category ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Suche beenden"
                hitSlop={8}
                onPress={() => {
                  changeSearch('');
                  change({ kind });
                }}
                style={[styles.clear, { backgroundColor: theme.fill }]}>
                <ThemedText style={[styles.clearLabel, { color: theme.textSecondary }]}>✕</ThemedText>
              </Pressable>
            ) : null}
          </View>

          {browsing ? null : (
            <View style={styles.filters}>
              <Select label="Was" hideLabel value={kind} options={KINDS} onChange={(k) => change({ kind: k })} />
              {kind === 'meals' ? null : (
                <Select
                  label="Sortierung"
                  hideLabel
                  value={kind === 'recipes' && sort === 'own' ? 'frequent' : sort}
                  options={kind === 'recipes' ? SORTS.filter((s) => s.value !== 'own') : SORTS}
                  onChange={setSort}
                />
              )}
            </View>
          )}

          {error ? <Banner>{error}</Banner> : null}

          {groups.map((g) => {
            const n = shown[g.id] ?? g.first;
            return (
              <FoodList
                key={g.id}
                title={g.title}
                items={g.items.slice(0, n)}
                onMore={g.items.length > n ? () => setShown({ ...shown, [g.id]: n + 40 }) : undefined}
              />
            );
          })}

          {!groups.length ? (
            <ThemedText type="small" themeColor="textSecondary" style={styles.note}>
              {browsing
                ? search.loading
                  ? 'Suche …'
                  : 'Nichts gefunden. Versuche ein kürzeres Wort oder lege das Produkt unter „Mehr“ an.'
                : q
                  ? 'Nichts gefunden.'
                  : {
                      foods:
                        sort === 'own'
                          ? 'Du hast noch keine eigenen Lebensmittel angelegt. Das geht unter „Mehr“.'
                          : 'Hier erscheinen bald deine Lebensmittel mit der gewohnten Menge. Suche oben oder stöbere in den Kategorien.',
                      recipes: 'Noch keine Rezepte. Unter „Mehr“ kannst du eines anlegen.',
                      meals: 'Noch keine Mahlzeiten. Unter „Mehr“ kannst du die aktuelle speichern.',
                    }[kind]}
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

          {/* Solange es wenig Gewohntes gibt, gleich zum Stöbern einladen; sonst steht das unter „Mehr“ */}
          {kind === 'foods' && !browsing && lists.picks.length < 5 ? (
            <CategoryGrid onSelect={(id) => change({ category: id })} />
          ) : null}

          {browsing ? (
            <ThemedText type="footnote" themeColor="textSecondary" style={styles.note}>
              Daten: Bundeslebensmittelschlüssel 4.0 (Max Rubner-Institut, CC BY 4.0, Brennwert berechnet) und Open Food
              Facts (ODbL).
            </ThemedText>
          ) : null}
        </ScrollView>
      </ScreenTransition>
      <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, Spacing.three) }]}>
        <Button title="Fertig" onPress={() => goBack(params)} />
      </View>
    </ThemedView>
  );
}

function Tile({
  icon,
  label,
  color,
  onPress,
}: {
  icon: AddIconName;
  label: string;
  color: string;
  onPress: () => void;
}) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [
        styles.tile,
        {
          backgroundColor: theme.backgroundElement,
          borderColor: theme.cardBorder,
          transform: [{ scale: pressed ? 0.96 : 1 }],
        },
      ]}>
      <AddIcon name={icon} color={color} on={theme.backgroundElement} />
      <ThemedText type="smallBold">{label}</ThemedText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  tabular: { fontVariant: ['tabular-nums'] },
  content: {
    padding: Spacing.three,
    gap: Spacing.three,
    paddingBottom: Spacing.four,
    width: '100%',
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
  },
  counter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingLeft: 4,
    paddingRight: 11,
    height: 32,
    borderRadius: 16,
    marginRight: Spacing.three,
  },
  count: {
    minWidth: 24,
    height: 24,
    borderRadius: 12,
    paddingHorizontal: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tiles: { flexDirection: 'row', gap: 10 },
  tile: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    minHeight: 92,
    borderRadius: 22,
    borderWidth: 1,
    borderCurve: 'continuous',
    boxShadow: '0 6px 20px rgba(10,16,32,0.10)',
  },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 18,
    borderWidth: 1,
    paddingLeft: Spacing.three,
    paddingRight: 10,
    gap: 10,
  },
  searchInput: { flex: 1, minWidth: 0, minHeight: 50, fontSize: 17 },
  clear: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  clearLabel: { fontSize: 12, lineHeight: 14, fontWeight: 600 },
  filters: { flexDirection: 'row', gap: 10 },
  note: { paddingHorizontal: Spacing.three },
  footer: {
    paddingHorizontal: Spacing.three,
    paddingTop: 12,
    width: '100%',
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
  },
});
