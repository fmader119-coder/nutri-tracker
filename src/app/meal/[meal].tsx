import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';

import { CopyTarget, type CopyTargetValue } from '@/components/copy-target';
import { EnergyHero } from '@/components/meal-overview';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Banner, Button, formatNumber, Section, Separator } from '@/components/ui/primitives';
import { ScreenTransition } from '@/components/ui/screen-transition';
import { MaxContentWidth, Spacing } from '@/constants/theme';
import { addItems, deleteEntry } from '@/data/diary';
import { db } from '@/db/client';
import { addDays, formatDayLabel, todayKey } from '@/domain/dates';
import { formatAmount, MEAL_LABEL_DE, MEALS, visibleMeals, type Meal } from '@/domain/diary';
import { useDay } from '@/hooks/use-day';
import { useTheme } from '@/hooks/use-theme';

type Entry = ReturnType<typeof useDay>['entries'][number];

/**
 * Eine Mahlzeit: Übersicht gegen das Mahlzeiten-Ziel, alle Produkte und „Lebensmittel hinzufügen“.
 * Über „Auswählen“ lassen sich einzelne Produkte in eine andere Mahlzeit oder an einen anderen Tag kopieren.
 */
export default function MealScreen() {
  const params = useLocalSearchParams<{ meal: Meal; date?: string }>();
  const meal = MEALS.includes(params.meal) ? params.meal : 'snack';
  const date = params.date ?? todayKey();
  const { summary, entries, settings } = useDay(date);
  const insets = useSafeAreaInsets();
  const items = entries.filter((e) => e.meal === meal);

  /** IDs der angehakten Einträge; null = normale Ansicht */
  const [selected, setSelected] = useState<readonly string[] | null>(null);
  /** gesetzt, sobald das Ziel gewählt wird */
  const [target, setTarget] = useState<CopyTargetValue | null>(null);
  const [copied, setCopied] = useState<(CopyTargetValue & { count: number }) | null>(null);
  const [error, setError] = useState<string | null>(null);
  const chosen = items.filter((e) => selected?.includes(e.id));
  const all = chosen.length === items.length;

  const toggle = (id: string) =>
    setSelected((ids) => (ids?.includes(id) ? ids.filter((x) => x !== id) : [...(ids ?? []), id]));
  const cancel = () => {
    setSelected(null);
    setTarget(null);
    setError(null);
  };
  const copy = () => {
    if (!target) return;
    try {
      addItems(db, target, chosen);
      setCopied({ ...target, count: chosen.length });
      cancel();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <ThemedView style={styles.flex}>
      <Stack.Screen
        options={{
          title: target ? 'Kopieren' : MEAL_LABEL_DE[meal],
          headerRight: () =>
            selected || items.length ? (
              <HeaderButton
                title={selected ? 'Abbrechen' : 'Auswählen'}
                onPress={() => {
                  setCopied(null);
                  if (selected) cancel();
                  else setSelected([]);
                }}
              />
            ) : null,
        }}
      />
      <ScreenTransition kind="push">
        {/* `key`: Die Zielauswahl beginnt oben, auch wenn die Liste gescrollt war */}
        <ScrollView key={target ? 'target' : 'list'} contentContainerStyle={styles.content}>
          {target ? (
            <CopyTarget value={target} onChange={setTarget} meals={visibleMeals(settings.mealPlan, [{ meal }])} />
          ) : (
            <>
              {copied ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => {
                    setCopied(null);
                    router.push({ pathname: '/meal/[meal]', params: { meal: copied.meal, date: copied.date } });
                  }}>
                  <Banner tone="info">
                    {`${copied.count} Lebensmittel kopiert: ${MEAL_LABEL_DE[copied.meal]}, ${formatDayLabel(copied.date)}. Ansehen ›`}
                  </Banner>
                </Pressable>
              ) : null}
              {selected ? null : <EnergyHero progress={summary.byMeal[meal]} />}

              <Section
                title={`${formatDayLabel(date)} · ${items.length} ${items.length === 1 ? 'Eintrag' : 'Einträge'}`}
                style={styles.list}
                footer={
                  selected
                    ? 'Tippe an, was du kopieren möchtest.'
                    : `Ziel: ${settings.mealPlan.percent[meal]} % deines Tagesziels.${
                        items.some((e) => e.foodId) ? ' Tippe auf ein Produkt, um die Menge zu ändern.' : ''
                      }`
                }>
                {items.length === 0 ? (
                  <ThemedText type="small" themeColor="textSecondary" style={styles.empty}>
                    Noch nichts eingetragen.
                  </ThemedText>
                ) : null}
                {items.map((e, i) => (
                  <View key={e.id}>
                    {i > 0 ? <Separator inset={Spacing.three} /> : null}
                    <EntryRow
                      entry={e}
                      checked={selected ? selected.includes(e.id) : undefined}
                      onToggle={() => toggle(e.id)}
                    />
                  </View>
                ))}
              </Section>
              {selected ? (
                <Button
                  title={all ? 'Auswahl aufheben' : 'Alle auswählen'}
                  variant="ghost"
                  onPress={() => setSelected(all ? [] : items.map((e) => e.id))}
                />
              ) : null}
            </>
          )}
          {error ? <Banner>{error}</Banner> : null}
        </ScrollView>
      </ScreenTransition>
      <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, Spacing.three) }]}>
        {target ? (
          <Button title={`${chosen.length} hierher kopieren`} disabled={!chosen.length} onPress={copy} />
        ) : selected ? (
          <Button
            title={chosen.length ? `${chosen.length} kopieren nach …` : 'Kopieren nach …'}
            disabled={!chosen.length}
            // Vorschlag: dieselbe Mahlzeit heute, vom heutigen Tag aus morgen
            onPress={() => setTarget({ meal, date: date === todayKey() ? addDays(date, 1) : todayKey() })}
          />
        ) : (
          <Button
            title="+  Lebensmittel hinzufügen"
            onPress={() => router.push({ pathname: '/add-entry', params: { date, meal } })}
          />
        )}
      </View>
    </ThemedView>
  );
}

function HeaderButton({ title, onPress }: { title: string; onPress: () => void }) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      hitSlop={8}
      onPress={onPress}
      style={({ pressed }) => [styles.headerButton, { opacity: pressed ? 0.6 : 1 }]}>
      <ThemedText type="smallBold" style={{ color: theme.accentText }}>
        {title}
      </ThemedText>
    </Pressable>
  );
}

function EntryRow({
  entry: e,
  checked,
  onToggle,
}: {
  entry: Entry;
  /** nur beim Auswählen gesetzt: Dann hakt die ganze Zeile an und ab */
  checked?: boolean;
  onToggle: () => void;
}) {
  const theme = useTheme();
  const n = e.nutrients;
  const amount = formatAmount(e);
  const selecting = checked !== undefined;
  return (
    <View style={styles.entry}>
      <Pressable
        accessibilityRole={selecting ? 'checkbox' : 'button'}
        accessibilityState={selecting ? { checked } : undefined}
        aria-checked={checked}
        accessibilityLabel={`${e.name}, ${Math.round(n.energyKcal ?? 0)} Kilokalorien${
          e.foodId && !selecting ? ', Menge ändern' : ''
        }`}
        disabled={!selecting && !e.foodId}
        onPress={() => {
          if (selecting) return onToggle();
          router.push({ pathname: '/food/[id]', params: { id: e.foodId!, date: e.date, meal: e.meal, entry: e.id } });
        }}
        style={({ pressed }) => [styles.entryMain, { opacity: pressed ? 0.6 : 1 }]}>
        {selecting ? (
          <View
            style={[
              styles.check,
              checked
                ? { backgroundColor: theme.accent, borderColor: theme.accent }
                : { borderColor: theme.textSecondary },
            ]}>
            {checked ? (
              <Svg width={16} height={16} viewBox="0 0 18 18">
                <Path
                  d="M4 9.5 7.5 13 14 5.5"
                  stroke={theme.onAccent}
                  strokeWidth={2.4}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  fill="none"
                />
              </Svg>
            ) : null}
          </View>
        ) : null}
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
      {selecting ? null : (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${e.name} löschen`}
          hitSlop={8}
          onPress={() => deleteEntry(db, e.id)}
          style={({ pressed }) => [styles.delete, { backgroundColor: theme.fill, opacity: pressed ? 0.6 : 1 }]}>
          <ThemedText style={[styles.deleteLabel, { color: theme.textSecondary }]}>✕</ThemedText>
        </Pressable>
      )}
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
  check: { width: 26, height: 26, borderRadius: 13, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  headerButton: { paddingHorizontal: Spacing.three, minHeight: 44, justifyContent: 'center' },
  footer: {
    paddingHorizontal: Spacing.three,
    paddingTop: 12,
    width: '100%',
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
  },
});
