import { router } from 'expo-router';
import { Platform, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { DayHero, MealSummary } from '@/components/meal-overview';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { NavButton } from '@/components/ui/nav-button';
import { Card } from '@/components/ui/primitives';
import { ScreenTransition } from '@/components/ui/screen-transition';
import { Glow } from '@/components/ui/surface';
import { BottomTabInset, MaxContentWidth, Spacing } from '@/constants/theme';
import { addDays, formatDayLabel, formatLongDate, todayKey } from '@/domain/dates';
import { MEAL_LABEL_DE, MEALS } from '@/domain/diary';
import { useDay } from '@/hooks/use-day';
import { selectDate, useSelectedDate } from '@/hooks/use-selected-date';
import { useTheme } from '@/hooks/use-theme';

/** Höhe der schwebenden Tab-Leiste im Web (siehe app-tabs.web.tsx) */
const WEB_TAB_BAR = 62;
/** Darunter wird die flache Darstellung genutzt, damit alles ohne Scrollen Platz hat. */
const ROOMY_HEIGHT = 660;

export default function DiaryScreen() {
  const date = useSelectedDate();
  const { day, sessions, trainingKcal, summary, entries } = useDay(date);
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const bottom =
    Platform.OS === 'web' ? Math.max(insets.bottom, 12) + WEB_TAB_BAR : Math.max(insets.bottom, BottomTabInset);
  const warning = day.targets.warnings[0];
  /** Geplantes, das noch geloggt werden muss */
  const open = date <= todayKey() && sessions.done.some((t) => !t);
  const compact = height - insets.top - bottom - (warning ? 40 : 0) < ROOMY_HEIGHT;

  return (
    <ThemedView style={styles.flex}>
      <Glow />
      <ScreenTransition kind="tab">
        <SafeAreaView style={styles.flex} edges={['top']}>
          {/* Füllt genau den Bildschirm; scrollt nur, wenn es wirklich nicht passt (z. B. sehr große Schrift) */}
          <ScrollView
            alwaysBounceVertical={false}
            contentContainerStyle={[
              styles.content,
              compact ? styles.contentCompact : null,
              { paddingBottom: bottom + Spacing.two },
            ]}>
            <View style={styles.header}>
              <View style={styles.flex}>
                <ThemedText
                  type="largeTitle"
                  accessibilityRole="header"
                  numberOfLines={1}
                  style={compact ? styles.titleCompact : null}>
                  {formatDayLabel(date)}
                </ThemedText>
                <View style={styles.subRow}>
                  <ThemedText type="footnote" themeColor="textSecondary">
                    {formatLongDate(date)}
                  </ThemedText>
                  {date !== todayKey() ? (
                    <Pressable accessibilityRole="button" hitSlop={12} onPress={() => selectDate(todayKey())}>
                      <ThemedText type="footnote" style={[styles.bold, { color: theme.accentText }]}>
                        Zu heute
                      </ThemedText>
                    </Pressable>
                  ) : null}
                </View>
              </View>
              <NavButton label="‹" onPress={() => selectDate(addDays(date, -1))} a11y="Vorheriger Tag" />
              <NavButton label="›" onPress={() => selectDate(addDays(date, 1))} a11y="Nächster Tag" />
            </View>

            {warning ? (
              <Pressable
                accessibilityRole="button"
                onPress={() => router.navigate('/profiles')}
                style={[styles.warning, { backgroundColor: theme.warningSoft }]}>
                <ThemedText type="footnote" numberOfLines={1} style={{ color: theme.warning }}>
                  {warning.code === 'MISSING_BODY_WEIGHT'
                    ? 'Körpergewicht fehlt – hier eintragen ›'
                    : 'Makro-Ziele passen nicht zusammen – prüfen ›'}
                </ThemedText>
              </Pressable>
            ) : null}

            <DayHero progress={summary} trainingKcal={trainingKcal} trainingOpen={open} compact={compact} />

            {/* Mahlzeiten: nur Grundwerte; Produkte und Hinzufügen gibt es in der Mahlzeit selbst */}
            {MEALS.map((meal) => (
              <Pressable
                key={meal}
                accessibilityRole="button"
                accessibilityLabel={`${MEAL_LABEL_DE[meal]} öffnen`}
                onPress={() => router.push({ pathname: '/meal/[meal]', params: { meal, date } })}
                style={({ pressed }) => [styles.meal, { opacity: pressed ? 0.7 : 1 }]}>
                <Card style={[styles.mealCard, compact ? styles.mealCardCompact : null]}>
                  <MealSummary
                    meal={meal}
                    progress={summary.byMeal[meal]}
                    count={entries.filter((e) => e.meal === meal).length}
                    compact={compact}
                  />
                </Card>
              </Pressable>
            ))}
          </ScrollView>
        </SafeAreaView>
      </ScreenTransition>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  bold: { fontWeight: 700 },
  content: {
    flexGrow: 1,
    paddingHorizontal: Spacing.three,
    paddingTop: Spacing.one,
    gap: 10,
    width: '100%',
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
  },
  contentCompact: { gap: 8, paddingTop: 0 },
  header: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, paddingHorizontal: 4 },
  titleCompact: { fontSize: 26, lineHeight: 30 },
  subRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  warning: { borderRadius: 12, paddingHorizontal: 12, paddingVertical: 6 },
  // Restliche Höhe gleichmäßig auf die vier Mahlzeiten verteilen
  meal: { flexGrow: 1, flexShrink: 0, maxHeight: 112 },
  mealCard: { flexGrow: 1, justifyContent: 'center', paddingVertical: 8, paddingHorizontal: 14 },
  mealCardCompact: { paddingVertical: 6 },
});
