import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { ScreenTransition } from '@/components/ui/screen-transition';
import {
  Banner,
  Button,
  Chip,
  formatNumber,
  NumberField,
  parseNumber,
  Section,
  Segmented,
  Separator,
} from '@/components/ui/primitives';
import { MaxContentWidth, Spacing } from '@/constants/theme';
import { addFoodEntry, entryQuery, updateFoodEntry } from '@/data/diary';
import { foodQuery } from '@/data/foods';
import { db } from '@/db/client';
import { useLiveQuery } from '@/db/live';
import { diaryEntries, foods } from '@/db/schema';
import { todayKey } from '@/domain/dates';
import {
  MEAL_SHORT_DE,
  visibleMeals,
  nutrientsForPortion,
  type Meal,
  type Portion,
  type Serving,
} from '@/domain/diary';
import { useProfiles } from '@/hooks/use-day';
import { NUTRIENTS, type NutrientKey } from '@/domain/nutrients';

const DETAIL_KEYS: NutrientKey[] = ['sugar', 'saturatedFat', 'fiber', 'salt'];

const SOURCE_LABEL: Record<string, string> = {
  user: 'eigenes Produkt',
  bls: 'Bundeslebensmittelschlüssel 4.0',
  off: 'Open Food Facts',
};
/** Vorauswahl: eine Portion, aber nie die ganze Packung oder Literflasche. */
const typicalServing = (servings: readonly Serving[]) =>
  servings.find((s) => s.id !== 'package' && s.amount <= 500)?.id;
const formatInput = (n: number) => String(Math.round(n * 100) / 100).replace('.', ',');

/** Menge wählen und eintragen bzw. einen Eintrag ändern. */
export default function FoodScreen() {
  const params = useLocalSearchParams<{ id: string; date?: string; meal?: Meal; entry?: string }>();
  const food = useLiveQuery(() => foodQuery(db, params.id).get(), [foods]);
  // Mit `entry` wird ein vorhandener Eintrag geändert statt ein neuer angelegt
  const entry = useLiveQuery(() => (params.entry ? entryQuery(db, params.entry).get() : undefined), [diaryEntries]);
  const { settings } = useProfiles();
  const [meal, setMeal] = useState<Meal>(params.meal ?? 'snack');
  // 'base' = g/ml, sonst Portions-ID
  const [unit, setUnit] = useState<string | null>(null);
  const [amountText, setAmountText] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (!food) {
    return (
      <ThemedView style={[styles.flex, styles.center]}>
        <ThemedText themeColor="textSecondary">Lebensmittel nicht gefunden.</ThemedText>
      </ThemedView>
    );
  }

  const u = food.baseUnit;
  const entryServing = entry?.servingCount ? food.servings.find((s) => s.label === entry.servingLabel) : undefined;
  const initialUnit = entry ? (entryServing?.id ?? 'base') : (typicalServing(food.servings) ?? 'base');
  const selected = unit ?? initialUnit;
  const isBase = selected === 'base';
  // Beim Ändern steht die bisherige Menge drin, solange die Einheit nicht gewechselt wird
  const previous = entry && unit === null ? (entryServing ? entry.servingCount : entry.amount) : null;
  const amountDefault = previous ? formatInput(previous) : isBase ? '100' : '1';
  const amount = parseNumber(amountText ?? amountDefault);
  const portion: Portion | null =
    amount && amount > 0
      ? isBase
        ? { unit: 'base', amount }
        : { unit: 'serving', servingId: selected, count: amount }
      : null;
  const n = portion ? nutrientsForPortion(food, portion) : {};
  const grams = portion
    ? isBase
      ? amount!
      : (food.servings.find((s) => s.id === selected)?.amount ?? 0) * amount!
    : 0;
  const missing = (['protein', 'carbs', 'fat'] as const).filter((k) => food.per100[k] === undefined);

  const save = () => {
    if (!portion) return setError('Bitte eine Menge angeben.');
    try {
      const date = params.date ?? todayKey();
      if (entry) updateFoodEntry(db, entry.id, { meal, food, portion });
      else addFoodEntry(db, { date, meal, food, portion });
      router.dismissTo({ pathname: '/meal/[meal]', params: { meal, date } });
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const fmt = (k: NutrientKey, digits = 1) => {
    const v = n[k];
    return v === undefined ? '–' : `${formatNumber(v, digits)} ${NUTRIENTS[k].unit}`;
  };

  return (
    <ThemedView style={styles.flex}>
      <Stack.Screen options={{ title: food.brand ?? 'Lebensmittel' }} />
      <ScreenTransition kind="modal">
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <View style={styles.head}>
            <ThemedText type="title" style={styles.name}>
              {food.name}
            </ThemedText>
            <ThemedText type="footnote" themeColor="textSecondary">
              {[
                food.brand,
                `${formatNumber(food.per100.energyKcal ?? 0)} kcal / 100 ${u}`,
                SOURCE_LABEL[food.source] ?? null,
              ]
                .filter(Boolean)
                .join(' · ')}
            </ThemedText>
          </View>

          <Section title="Menge">
            <View style={styles.chips}>
              {food.servings.map((s) => (
                <Chip
                  key={s.id}
                  label={`${s.label}`}
                  selected={selected === s.id}
                  onPress={() => {
                    setUnit(s.id);
                    setAmountText(null);
                  }}
                />
              ))}
              <Chip
                label={u === 'ml' ? 'Milliliter' : 'Gramm'}
                selected={isBase}
                onPress={() => {
                  setUnit('base');
                  setAmountText(null);
                }}
              />
            </View>
            <NumberField
              value={amountText ?? amountDefault}
              onChangeText={setAmountText}
              unit={isBase ? u : `× (${formatNumber(grams / (amount || 1))} ${u})`}
            />
          </Section>

          <Section title={`Nährwerte für ${formatNumber(grams)} ${u}`}>
            <View style={styles.kcalRow}>
              <ThemedText type="title" style={styles.tabular}>
                {formatNumber(n.energyKcal ?? 0)}
              </ThemedText>
              <ThemedText themeColor="textSecondary">kcal</ThemedText>
            </View>
            <View style={styles.macros}>
              {(['protein', 'carbs', 'fat'] as const).map((k) => (
                <View key={k} style={styles.macro}>
                  <ThemedText type="footnote" themeColor="textSecondary">
                    {NUTRIENTS[k].label}
                  </ThemedText>
                  <ThemedText type="headline" style={styles.tabular}>
                    {fmt(k)}
                  </ThemedText>
                </View>
              ))}
            </View>
            {DETAIL_KEYS.some((k) => n[k] !== undefined) ? (
              <>
                <Separator />
                {DETAIL_KEYS.filter((k) => n[k] !== undefined).map((k) => (
                  <View key={k} style={styles.detail}>
                    <ThemedText type="small">{NUTRIENTS[k].label}</ThemedText>
                    <ThemedText type="small" style={styles.tabular}>
                      {fmt(k, k === 'salt' ? 2 : 1)}
                    </ThemedText>
                  </View>
                ))}
              </>
            ) : null}
          </Section>

          {missing.length ? (
            <Banner>
              Für dieses Produkt fehlen Angaben ({missing.map((k) => NUTRIENTS[k].label).join(', ')}). Die kcal stimmen,
              die Makros sind unvollständig.
            </Banner>
          ) : null}

          <Segmented
            options={visibleMeals(settings.mealPlan, [{ meal }]).map((m) => ({ value: m, label: MEAL_SHORT_DE[m] }))}
            value={meal}
            onChange={setMeal}
          />
          {error ? <Banner>{error}</Banner> : null}
          <Button title={entry ? 'Änderung speichern' : 'Hinzufügen'} onPress={save} disabled={!portion} />
        </ScrollView>
      </ScreenTransition>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  center: { alignItems: 'center', justifyContent: 'center' },
  tabular: { fontVariant: ['tabular-nums'] },
  content: {
    padding: Spacing.three,
    gap: Spacing.three,
    width: '100%',
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
  },
  head: { gap: 4, paddingHorizontal: 4 },
  name: { fontSize: 26, lineHeight: 32 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  kcalRow: { flexDirection: 'row', alignItems: 'baseline', gap: 6 },
  macros: { flexDirection: 'row' },
  macro: { flex: 1, gap: 2 },
  detail: { flexDirection: 'row', justifyContent: 'space-between' },
});
