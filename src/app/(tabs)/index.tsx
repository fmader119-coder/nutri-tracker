import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { EnergyHero, MealSummary } from '@/components/meal-overview';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { ScreenTransition } from '@/components/ui/screen-transition';
import { Glow } from '@/components/ui/surface';
import { Banner, Card, formatNumber } from '@/components/ui/primitives';
import { MaxContentWidth, Spacing, TabBarClearance } from '@/constants/theme';
import { addDays, formatDayLabel, todayKey } from '@/domain/dates';
import { MEAL_LABEL_DE, MEALS } from '@/domain/diary';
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
      <Glow />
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

            <EnergyHero progress={summary} />

            {/* Mahlzeiten: nur Grundwerte; Produkte und Hinzufügen gibt es in der Mahlzeit selbst */}
            {MEALS.map((meal) => {
              const count = entries.filter((e) => e.meal === meal).length;
              return (
                <Pressable
                  key={meal}
                  accessibilityRole="button"
                  accessibilityLabel={`${MEAL_LABEL_DE[meal]} öffnen`}
                  onPress={() => router.push({ pathname: '/meal/[meal]', params: { meal, date } })}
                  style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}>
                  <Card style={styles.mealCard}>
                    <MealSummary meal={meal} progress={summary.byMeal[meal]} count={count} />
                  </Card>
                </Pressable>
              );
            })}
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
  mealCard: { padding: 14 },
});
