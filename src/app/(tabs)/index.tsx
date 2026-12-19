import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { ScreenTransition } from '@/components/ui/screen-transition';
import { EnergyRing } from '@/components/ui/energy-ring';
import { Banner, Card, formatNumber, ProgressBar, Separator } from '@/components/ui/primitives';
import { MaxContentWidth, Spacing, TabBarClearance, type ThemeColor } from '@/constants/theme';
import { deleteEntry } from '@/data/diary';
import { db } from '@/db/client';
import { addDays, formatDayLabel, todayKey } from '@/domain/dates';
import { MEAL_LABEL_DE, MEALS, type Meal, type Progress } from '@/domain/diary';
import { describeWarning } from '@/domain/goals';
import { useDay } from '@/hooks/use-day';
import { useDayTraining } from '@/hooks/use-training';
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
  const training = useDayTraining(date);
  const theme = useTheme();
  const isToday = date === todayKey();
  const longDate = new Date(`${date}T00:00:00Z`).toLocaleDateString('de-DE', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  });

  return (
    <ThemedView style={styles.flex}>
      <ScreenTransition kind="tab">
        <SafeAreaView style={styles.flex} edges={['top']}>
          <ScrollView contentContainerStyle={styles.content}>
            {/* Kopf: großer Titel links, Tagesnavigation rechts */}
            <View style={styles.header}>
              <View style={styles.flex}>
                <ThemedText type="largeTitle" accessibilityRole="header" numberOfLines={1}>
                  {formatDayLabel(date)}
                </ThemedText>
                <View style={styles.subRow}>
                  <ThemedText type="small" themeColor="textSecondary">
                    {longDate}
                  </ThemedText>
                  {!isToday ? (
                    <Pressable accessibilityRole="button" hitSlop={12} onPress={() => setDate(todayKey())}>
                      <ThemedText type="smallBold" style={{ color: theme.accentText }}>
                        Zu heute
                      </ThemedText>
                    </Pressable>
                  ) : null}
                </View>
              </View>
              <View style={styles.navGroup}>
                <NavButton label="‹" onPress={() => setDate(addDays(date, -1))} a11y="Vorheriger Tag" />
                <NavButton label="›" onPress={() => setDate(addDays(date, 1))} a11y="Nächster Tag" />
              </View>
            </View>

            {/* Tagesprofil */}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Tagesprofil ${day.profileName}, ${SOURCE_LABEL[day.source]}. Ändern`}
              onPress={() => router.push({ pathname: '/day-profile', params: { date } })}
              style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}>
              <Card style={styles.profileRow}>
                <View style={[styles.emojiBadge, { backgroundColor: theme.accentSoft }]}>
                  <ThemedText style={styles.emoji}>{day.emoji}</ThemedText>
                </View>
                <View style={styles.flex}>
                  <ThemedText type="headline" numberOfLines={1}>
                    {day.profileName}
                    {day.energyDeltaKcal ? (
                      <ThemedText type="headline" style={{ color: theme.accentText }}>
                        {`  ${day.energyDeltaKcal > 0 ? '+' : '−'}${formatNumber(Math.abs(day.energyDeltaKcal))} kcal`}
                      </ThemedText>
                    ) : null}
                  </ThemedText>
                  <ThemedText type="footnote" themeColor="textSecondary" numberOfLines={1}>
                    {training ? `Training: ${training.label}` : SOURCE_LABEL[day.source]}
                  </ThemedText>
                </View>
                <ThemedText style={[styles.chevron, { color: theme.textSecondary }]}>›</ThemedText>
              </Card>
            </Pressable>

            {day.targets.warnings.map((w, i) => (
              <Banner key={i}>{describeWarning(w)}</Banner>
            ))}

            {/* Kalorien & Makros */}
            <Card style={styles.energyCard}>
              <View style={styles.ringRow}>
                <Stat label="Gegessen" value={summary.energy.consumed} />
                <EnergyRing consumed={summary.energy.consumed} target={summary.energy.target} />
                <Stat label="Ziel" value={summary.energy.target} />
              </View>
              <Separator />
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
      </ScreenTransition>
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
      style={({ pressed }) => [styles.navButton, { backgroundColor: theme.fill, opacity: pressed ? 0.6 : 1 }]}>
      <ThemedText style={[styles.navLabel, { color: theme.accentText }]}>{label}</ThemedText>
    </Pressable>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <View style={styles.stat}>
      <ThemedText type="headline" style={styles.tabular}>
        {formatNumber(Math.round(value))}
      </ThemedText>
      <ThemedText type="footnote" themeColor="textSecondary">
        {label}
      </ThemedText>
    </View>
  );
}

function Macro({ label, p, color }: { label: string; p: Progress; color: ThemeColor }) {
  return (
    <View style={styles.macro}>
      <ThemedText type="footnote" themeColor="textSecondary" numberOfLines={1}>
        {label}
      </ThemedText>
      <ProgressBar ratio={p.ratio} color={color} height={6} />
      <ThemedText type="small" style={styles.tabular}>
        <ThemedText type="smallBold">{formatNumber(Math.round(p.consumed))}</ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          {' '}
          / {formatNumber(p.target)} g
        </ThemedText>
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
    <Card style={styles.mealCard}>
      <View style={styles.mealHeader}>
        <View style={styles.flex}>
          <ThemedText type="headline">{MEAL_LABEL_DE[meal]}</ThemedText>
          <ThemedText type="footnote" themeColor="textSecondary">
            {entries.length ? `${formatNumber(Math.round(kcal))} kcal` : 'Noch nichts eingetragen'}
          </ThemedText>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${MEAL_LABEL_DE[meal]}: Eintrag hinzufügen`}
          onPress={onAdd}
          hitSlop={4}
          style={({ pressed }) => [
            styles.addButton,
            { backgroundColor: theme.accentSoft, opacity: pressed ? 0.6 : 1 },
          ]}>
          <ThemedText style={[styles.addLabel, { color: theme.accentText }]}>+</ThemedText>
        </Pressable>
      </View>
      {entries.map((e) => (
        <View key={e.id}>
          <Separator />
          <View style={styles.entry}>
            <View style={styles.flex}>
              <ThemedText type="small" numberOfLines={1}>
                {e.name}
              </ThemedText>
              <ThemedText type="footnote" themeColor="textSecondary" numberOfLines={1}>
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
            <ThemedText type="smallBold" style={styles.tabular}>
              {formatNumber(Math.round(e.nutrients.energyKcal ?? 0))}
            </ThemedText>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${e.name} löschen`}
              hitSlop={8}
              onPress={() => deleteEntry(db, e.id)}
              style={({ pressed }) => [
                styles.deleteButton,
                { backgroundColor: theme.fill, opacity: pressed ? 0.6 : 1 },
              ]}>
              <ThemedText style={[styles.deleteLabel, { color: theme.textSecondary }]}>✕</ThemedText>
            </Pressable>
          </View>
        </View>
      ))}
    </Card>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: {
    paddingHorizontal: Spacing.three,
    paddingTop: Spacing.two,
    paddingBottom: TabBarClearance,
    gap: 14,
    width: '100%',
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
  },
  header: { flexDirection: 'row', alignItems: 'flex-end', gap: Spacing.two, paddingHorizontal: 4, marginBottom: 4 },
  subRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  navGroup: { flexDirection: 'row', gap: Spacing.two, paddingBottom: 2 },
  navButton: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  navLabel: { fontSize: 26, lineHeight: 30, fontWeight: 500, marginTop: -2 },
  profileRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 },
  emojiBadge: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  emoji: { fontSize: 24, lineHeight: 30 },
  chevron: { fontSize: 24, lineHeight: 28, fontWeight: 500 },
  energyCard: { gap: Spacing.three, paddingVertical: Spacing.four },
  ringRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  stat: { alignItems: 'center', minWidth: 64, gap: 2 },
  tabular: { fontVariant: ['tabular-nums'] },
  macroRow: { flexDirection: 'row', gap: Spacing.three },
  macro: { flex: 1, gap: 6 },
  mealCard: { gap: 4, paddingVertical: 12 },
  mealHeader: { flexDirection: 'row', alignItems: 'center', minHeight: 44, gap: Spacing.two, paddingBottom: 4 },
  addButton: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  addLabel: { fontSize: 24, lineHeight: 26, fontWeight: 500 },
  entry: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 52, paddingVertical: 8 },
  deleteButton: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  deleteLabel: { fontSize: 12, lineHeight: 14, fontWeight: 600 },
});
