import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Banner, Card, formatNumber, ProgressBar } from '@/components/ui/primitives';
import { MaxContentWidth, Spacing, type ThemeColor } from '@/constants/theme';
import { deleteEntry } from '@/data/diary';
import { db } from '@/db/client';
import { addDays, formatDayLabel, todayKey } from '@/domain/dates';
import { MEAL_LABEL_DE, MEALS, type Meal, type Progress } from '@/domain/diary';
import { describeWarning } from '@/domain/goals';
import { useDay } from '@/hooks/use-day';
import { useTheme } from '@/hooks/use-theme';

const SOURCE_LABEL = {
  snapshot: 'für diesen Tag festgelegt',
  day: 'für diesen Tag gewählt',
  schedule: 'laut Wochenplan',
  default: 'Standardprofil',
  fallback: 'Standardwerte',
} as const;

export default function DiaryScreen() {
  const [date, setDate] = useState(todayKey());
  const { day, summary, entries } = useDay(date);
  const theme = useTheme();
  const isToday = date === todayKey();

  return (
    <ThemedView style={styles.flex}>
      <SafeAreaView style={styles.flex} edges={['top']}>
        <ScrollView contentContainerStyle={styles.content}>
          {/* Datum */}
          <View style={styles.dateRow}>
            <NavButton label="‹" onPress={() => setDate(addDays(date, -1))} a11y="Vorheriger Tag" />
            <Pressable onPress={() => setDate(todayKey())} accessibilityRole="button">
              <ThemedText type="subtitle" style={styles.dateTitle}>
                {formatDayLabel(date)}
              </ThemedText>
              {!isToday ? (
                <ThemedText type="small" themeColor="textSecondary" style={styles.center}>
                  zu heute springen
                </ThemedText>
              ) : null}
            </Pressable>
            <NavButton label="›" onPress={() => setDate(addDays(date, 1))} a11y="Nächster Tag" />
          </View>

          {/* Tagesprofil */}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Tagesprofil ${day.profileName} ändern`}
            onPress={() => router.push({ pathname: '/day-profile', params: { date } })}
            style={({ pressed }) => [
              styles.profileChip,
              { backgroundColor: theme.accentSoft, opacity: pressed ? 0.75 : 1 },
            ]}>
            <ThemedText style={styles.emoji}>{day.emoji}</ThemedText>
            <View style={styles.flex}>
              <ThemedText type="smallBold" style={{ color: theme.accent }}>
                {day.profileName}
                {day.energyDeltaKcal
                  ? `  ${day.energyDeltaKcal > 0 ? '+' : '−'}${Math.abs(day.energyDeltaKcal)} kcal`
                  : ''}
              </ThemedText>
              <ThemedText type="small" themeColor="textSecondary">
                {SOURCE_LABEL[day.source]} · tippen zum Ändern
              </ThemedText>
            </View>
            <ThemedText style={{ color: theme.accent }}>▾</ThemedText>
          </Pressable>

          {day.targets.warnings.map((w, i) => (
            <Banner key={i}>{describeWarning(w)}</Banner>
          ))}

          {/* Kalorien & Makros */}
          <Card>
            <View style={styles.energyRow}>
              <Stat label="Gegessen" value={summary.energy.consumed} />
              <View style={styles.center}>
                <ThemedText style={styles.bigNumber}>
                  {formatNumber(Math.abs(Math.round(summary.energy.remaining)))}
                </ThemedText>
                <ThemedText type="small" themeColor="textSecondary">
                  {summary.energy.remaining >= 0 ? 'kcal übrig' : 'kcal zu viel'}
                </ThemedText>
              </View>
              <Stat label="Ziel" value={summary.energy.target} />
            </View>
            <ProgressBar ratio={summary.energy.ratio} color="accent" height={10} />
            <View style={styles.macroRow}>
              <Macro label="Protein" p={summary.protein} color="protein" />
              <Macro label="Kohlenhydrate" p={summary.carbs} color="carbs" />
              <Macro label="Fett" p={summary.fat} color="fat" />
            </View>
          </Card>

          {/* Mahlzeiten */}
          {MEALS.map((meal) => (
            <MealCard
              key={meal}
              meal={meal}
              kcal={summary.byMeal[meal].energyKcal ?? 0}
              entries={entries.filter((e) => e.meal === meal)}
              onAdd={() => router.push({ pathname: '/add-entry', params: { date, meal } })}
            />
          ))}
        </ScrollView>
      </SafeAreaView>
    </ThemedView>
  );
}

function NavButton({ label, onPress, a11y }: { label: string; onPress: () => void; a11y: string }) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={a11y}
      onPress={onPress}
      hitSlop={12}
      style={[styles.navButton, { backgroundColor: theme.backgroundElement }]}>
      <ThemedText type="subtitle" style={styles.navLabel}>
        {label}
      </ThemedText>
    </Pressable>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <View style={[styles.center, styles.stat]}>
      <ThemedText type="smallBold">{formatNumber(Math.round(value))}</ThemedText>
      <ThemedText type="small" themeColor="textSecondary">
        {label}
      </ThemedText>
    </View>
  );
}

function Macro({ label, p, color }: { label: string; p: Progress; color: ThemeColor }) {
  return (
    <View style={styles.macro}>
      <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
        {label}
      </ThemedText>
      <ProgressBar ratio={p.ratio} color={color} />
      <ThemedText type="small">
        {formatNumber(Math.round(p.consumed))} / {formatNumber(p.target)} g
      </ThemedText>
    </View>
  );
}

function MealCard({
  meal,
  kcal,
  entries,
  onAdd,
}: {
  meal: Meal;
  kcal: number;
  entries: ReturnType<typeof useDay>['entries'];
  onAdd: () => void;
}) {
  const theme = useTheme();
  return (
    <Card>
      <View style={styles.mealHeader}>
        <View style={styles.flex}>
          <ThemedText type="smallBold">{MEAL_LABEL_DE[meal]}</ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            {formatNumber(Math.round(kcal))} kcal
          </ThemedText>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${MEAL_LABEL_DE[meal]}: Eintrag hinzufügen`}
          onPress={onAdd}
          style={({ pressed }) => [styles.addButton, { backgroundColor: theme.accent, opacity: pressed ? 0.75 : 1 }]}>
          <ThemedText style={[styles.addLabel, { color: theme.background }]}>+</ThemedText>
        </Pressable>
      </View>
      {entries.map((e) => (
        <View key={e.id} style={[styles.entry, { borderTopColor: theme.backgroundSelected }]}>
          <View style={styles.flex}>
            <ThemedText type="small" numberOfLines={1}>
              {e.name}
            </ThemedText>
            <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
              {[
                e.brand,
                e.servingCount && e.servingLabel
                  ? `${formatNumber(e.servingCount, 1)} × ${e.servingLabel}`
                  : e.amount
                    ? `${formatNumber(e.amount)} ${e.baseUnit ?? 'g'}`
                    : null,
                `P ${formatNumber(e.nutrients.protein ?? 0)} · K ${formatNumber(e.nutrients.carbs ?? 0)} · F ${formatNumber(e.nutrients.fat ?? 0)}`,
              ]
                .filter(Boolean)
                .join(' · ')}
            </ThemedText>
          </View>
          <ThemedText type="smallBold">{formatNumber(Math.round(e.nutrients.energyKcal ?? 0))}</ThemedText>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${e.name} löschen`}
            hitSlop={10}
            onPress={() => deleteEntry(db, e.id)}>
            <ThemedText type="small" themeColor="textSecondary">
              ✕
            </ThemedText>
          </Pressable>
        </View>
      ))}
    </Card>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  center: { alignItems: 'center', textAlign: 'center' },
  content: {
    padding: Spacing.three,
    paddingBottom: 140,
    gap: Spacing.three,
    width: '100%',
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
  },
  dateRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  dateTitle: { fontSize: 24, lineHeight: 30, textAlign: 'center' },
  navButton: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  navLabel: { fontSize: 24, lineHeight: 28 },
  profileChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    padding: 12,
    borderRadius: 16,
  },
  emoji: { fontSize: 24, lineHeight: 30 },
  energyRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  stat: { minWidth: 80 },
  bigNumber: { fontSize: 36, lineHeight: 42, fontWeight: 700 },
  macroRow: { flexDirection: 'row', gap: Spacing.three, marginTop: Spacing.two },
  macro: { flex: 1, gap: 4 },
  mealHeader: { flexDirection: 'row', alignItems: 'center' },
  addButton: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  addLabel: { fontSize: 22, lineHeight: 24, fontWeight: 600 },
  entry: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: Spacing.two,
  },
});
