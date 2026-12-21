import { router, Stack, useLocalSearchParams } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { EnergyHero } from '@/components/meal-overview';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Button, formatNumber, Section, Separator } from '@/components/ui/primitives';
import { ScreenTransition } from '@/components/ui/screen-transition';
import { MaxContentWidth, Spacing } from '@/constants/theme';
import { deleteEntry } from '@/data/diary';
import { db } from '@/db/client';
import { formatDayLabel, todayKey } from '@/domain/dates';
import { MEAL_LABEL_DE, MEAL_SHARE, MEALS, type Meal } from '@/domain/diary';
import { useDay } from '@/hooks/use-day';
import { useTheme } from '@/hooks/use-theme';

type Entry = ReturnType<typeof useDay>['entries'][number];

/** Eine Mahlzeit: Übersicht gegen das Mahlzeiten-Ziel, alle Produkte und „Lebensmittel hinzufügen“. */
export default function MealScreen() {
  const params = useLocalSearchParams<{ meal: Meal; date?: string }>();
  const meal = MEALS.includes(params.meal) ? params.meal : 'snack';
  const date = params.date ?? todayKey();
  const { summary, entries } = useDay(date);
  const insets = useSafeAreaInsets();
  const items = entries.filter((e) => e.meal === meal);

  return (
    <ThemedView style={styles.flex}>
      <Stack.Screen options={{ title: MEAL_LABEL_DE[meal] }} />
      <ScreenTransition kind="push">
        <ScrollView contentContainerStyle={styles.content}>
          <EnergyHero progress={summary.byMeal[meal]} />

          <Section
            title={`${formatDayLabel(date)} · ${items.length} ${items.length === 1 ? 'Eintrag' : 'Einträge'}`}
            style={styles.list}
            footer={`Ziel: ${Math.round(MEAL_SHARE[meal] * 100)} % deines Tagesziels.${
              items.some((e) => e.foodId) ? ' Tippe auf ein Produkt, um die Menge zu ändern.' : ''
            }`}>
            {items.length === 0 ? (
              <ThemedText type="small" themeColor="textSecondary" style={styles.empty}>
                Noch nichts eingetragen.
              </ThemedText>
            ) : null}
            {items.map((e, i) => (
              <View key={e.id}>
                {i > 0 ? <Separator inset={Spacing.three} /> : null}
                <EntryRow entry={e} />
              </View>
            ))}
          </Section>
        </ScrollView>
      </ScreenTransition>
      <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, Spacing.three) }]}>
        <Button
          title="+  Lebensmittel hinzufügen"
          onPress={() => router.push({ pathname: '/add-entry', params: { date, meal } })}
        />
      </View>
    </ThemedView>
  );
}

function EntryRow({ entry: e }: { entry: Entry }) {
  const theme = useTheme();
  const n = e.nutrients;
  const amount =
    e.servingCount && e.servingLabel
      ? e.servingCount === 1
        ? e.servingLabel
        : `${formatNumber(e.servingCount, 2)} × ${e.servingLabel.replace(/^1\s/, '')}`
      : e.amount
        ? `${formatNumber(e.amount)} ${e.baseUnit ?? 'g'}`
        : null;
  return (
    <View style={styles.entry}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${e.name}, ${Math.round(n.energyKcal ?? 0)} Kilokalorien${e.foodId ? ', Menge ändern' : ''}`}
        disabled={!e.foodId}
        onPress={() =>
          router.push({ pathname: '/food/[id]', params: { id: e.foodId!, date: e.date, meal: e.meal, entry: e.id } })
        }
        style={({ pressed }) => [styles.entryMain, { opacity: pressed ? 0.6 : 1 }]}>
        <View style={styles.flex}>
          <ThemedText type="smallBold" numberOfLines={2}>
            {e.name}
          </ThemedText>
          <ThemedText type="footnote" themeColor="textSecondary" numberOfLines={1}>
            {[e.brand, amount].filter(Boolean).join(' · ')}
          </ThemedText>
          <ThemedText type="footnote" themeColor="textSecondary" numberOfLines={1} style={styles.tabular}>
            {`KH ${formatNumber(n.carbs ?? 0)} g · E ${formatNumber(n.protein ?? 0)} g · F ${formatNumber(n.fat ?? 0)} g`}
          </ThemedText>
        </View>
        <ThemedText type="headline" style={styles.tabular}>
          {formatNumber(Math.round(n.energyKcal ?? 0))}
          <ThemedText type="footnote" themeColor="textSecondary">
            {' kcal'}
          </ThemedText>
        </ThemedText>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${e.name} löschen`}
        hitSlop={8}
        onPress={() => deleteEntry(db, e.id)}
        style={({ pressed }) => [styles.delete, { backgroundColor: theme.fill, opacity: pressed ? 0.6 : 1 }]}>
        <ThemedText style={[styles.deleteLabel, { color: theme.textSecondary }]}>✕</ThemedText>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  tabular: { fontVariant: ['tabular-nums'] },
  content: {
    padding: Spacing.three,
    gap: 20,
    width: '100%',
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
  },
  list: { paddingVertical: 4, paddingHorizontal: 0, gap: 0 },
  empty: { padding: Spacing.three },
  entry: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: Spacing.three },
  entryMain: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 },
  delete: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  deleteLabel: { fontSize: 12, lineHeight: 14, fontWeight: 600 },
  footer: {
    paddingHorizontal: Spacing.three,
    paddingTop: 12,
    width: '100%',
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
  },
});
