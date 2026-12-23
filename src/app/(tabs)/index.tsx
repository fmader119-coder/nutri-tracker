import { router } from 'expo-router';
import { Fragment } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Path } from 'react-native-svg';

import { DayHero, MealSummary, type Density } from '@/components/meal-overview';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { NavButton } from '@/components/ui/nav-button';
import { Card, Separator } from '@/components/ui/primitives';
import { ScreenTransition } from '@/components/ui/screen-transition';
import { BottomTabInset, MaxContentWidth, Spacing } from '@/constants/theme';
import { addDays, daysBetween, formatDayLabel, formatLongDate, formatShortDate, todayKey } from '@/domain/dates';
import { MEAL_LABEL_DE } from '@/domain/diary';
import { useDay } from '@/hooks/use-day';
import { selectDate, useSelectedDate } from '@/hooks/use-selected-date';
import { useTheme } from '@/hooks/use-theme';

/** Höhe der schwebenden Tab-Leiste im Web (siehe app-tabs.web.tsx) */
const WEB_TAB_BAR = 62;
/** Nötige Höhe mit vier Mahlzeiten und je weiterer Mahlzeit; sonst wird enger gepackt, damit nichts scrollt. */
const NEEDED = { roomy: [672, 88], compact: [508, 66], tight: [430, 54] } as const;
/** Kleinste Breite des Tagesbogens; was an Höhe übrig ist, macht ihn größer. */
const ARC = { roomy: 288, compact: 224, tight: 160 } as const;
const ARC_MAX = 300;

function layoutFor(height: number, meals: number): { density: Density; arcWidth: number } {
  const spare = (d: Density) => height - NEEDED[d][0] - (meals - 4) * NEEDED[d][1];
  const density = spare('roomy') >= 0 ? 'roomy' : spare('compact') >= 0 ? 'compact' : 'tight';
  // Der Bogen ist halb so hoch wie breit; so bleibt auch für die Mahlzeiten etwas übrig
  return { density, arcWidth: Math.min(ARC_MAX, ARC[density] + Math.max(0, spare(density))) };
}

export default function DiaryScreen() {
  const date = useSelectedDate();
  const { day, sessions, trainingKcal, summary, entries, meals } = useDay(date);
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const bottom =
    Platform.OS === 'web' ? Math.max(insets.bottom, 12) + WEB_TAB_BAR : Math.max(insets.bottom, BottomTabInset);
  const warning = day.targets.warnings[0];
  /** Geplantes, das noch geloggt werden muss */
  const open = date <= todayKey() && sessions.done.some((t) => !t);
  const { density, arcWidth } = layoutFor(height - insets.top - bottom - (warning ? 40 : 0), meals.length);
  const compact = density !== 'roomy';
  const tight = density === 'tight';

  return (
    <ThemedView style={styles.flex}>
      <ScreenTransition kind="tab">
        <SafeAreaView style={styles.flex} edges={['top']}>
          {/* Füllt genau den Bildschirm; scrollt nur, wenn es wirklich nicht passt (z. B. sehr große Schrift) */}
          <ScrollView
            alwaysBounceVertical={false}
            contentContainerStyle={[
              styles.content,
              compact ? styles.contentCompact : null,
              tight ? styles.contentTight : null,
              { paddingBottom: bottom + Spacing.two },
            ]}>
            <View style={styles.header}>
              <View style={styles.flex}>
                <ThemedText
                  type="largeTitle"
                  accessibilityRole="header"
                  numberOfLines={1}
                  style={compact ? styles.titleCompact : styles.title}>
                  {formatDayLabel(date)}
                </ThemedText>
                <View style={styles.subRow}>
                  {/* Der Titel nennt das Datum schon, außer bei Gestern/Heute/Morgen */}
                  {Math.abs(daysBetween(todayKey(), date)) <= 1 ? (
                    <ThemedText type="footnote" themeColor="textSecondary" numberOfLines={1} style={styles.shrink}>
                      {date === todayKey() ? formatLongDate(date) : formatShortDate(date)}
                    </ThemedText>
                  ) : null}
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
              <NavButton
                icon={<GearIcon color={theme.text} />}
                onPress={() => router.push('/settings')}
                a11y="Einstellungen"
              />
            </View>

            {warning ? (
              <Pressable
                accessibilityRole="button"
                onPress={() =>
                  warning.code === 'MISSING_BODY_WEIGHT' ? router.navigate('/weight') : router.push('/settings')
                }
                style={[styles.warning, { backgroundColor: theme.warningSoft }]}>
                <ThemedText type="footnote" numberOfLines={1} style={{ color: theme.warning }}>
                  {warning.code === 'MISSING_BODY_WEIGHT'
                    ? 'Körpergewicht fehlt – hier eintragen ›'
                    : 'Makro-Ziele passen nicht zusammen – prüfen ›'}
                </ThemedText>
              </Pressable>
            ) : null}

            <DayHero
              meals={meals}
              summary={summary}
              trainingKcal={trainingKcal}
              trainingOpen={open}
              arcWidth={arcWidth}
            />

            {/* Mahlzeiten: nur Grundwerte; Produkte und Hinzufügen gibt es in der Mahlzeit selbst */}
            <Card style={styles.meals}>
              {meals.map((meal, i) => (
                <Fragment key={meal}>
                  {i > 0 ? <Separator inset={tight ? 66 : compact ? 76 : 86} /> : null}
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`${MEAL_LABEL_DE[meal]} öffnen`}
                    onPress={() => router.push({ pathname: '/meal/[meal]', params: { meal, date } })}
                    style={({ pressed }) => [
                      styles.meal,
                      compact ? styles.mealCompact : null,
                      tight ? styles.mealTight : null,
                      { backgroundColor: pressed ? theme.fill : 'transparent' },
                    ]}>
                    <MealSummary
                      meal={meal}
                      progress={summary.byMeal[meal]}
                      count={entries.filter((e) => e.meal === meal).length}
                      density={density}
                    />
                  </Pressable>
                </Fragment>
              ))}
            </Card>
          </ScrollView>
        </SafeAreaView>
      </ScreenTransition>
    </ThemedView>
  );
}

function GearIcon({ color }: { color: string }) {
  const line = {
    stroke: color,
    strokeWidth: 1.9,
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
    fill: 'none',
  } as const;
  return (
    <Svg width={23} height={23} viewBox="0 0 24 24" aria-hidden>
      <Path
        {...line}
        d="M10.2 5.3L10.4 2.9L13.6 2.9L13.8 5.3L15.4 6.0L17.3 4.5L19.5 6.7L18.0 8.6L18.7 10.2L21.1 10.4L21.1 13.6L18.7 13.8L18.0 15.4L19.5 17.3L17.3 19.5L15.4 18.0L13.8 18.7L13.6 21.1L10.4 21.1L10.2 18.7L8.6 18.0L6.7 19.5L4.5 17.3L6.0 15.4L5.3 13.8L2.9 13.6L2.9 10.4L5.3 10.2L6.0 8.6L4.5 6.7L6.7 4.5L8.6 6.0z"
      />
      <Circle {...line} cx={12} cy={12} r={3.1} />
    </Svg>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  shrink: { flexShrink: 1 },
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
  contentTight: { gap: 6 },
  title: { fontSize: 30, lineHeight: 36 },
  titleCompact: { fontSize: 26, lineHeight: 30 },
  subRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  warning: { borderRadius: 12, paddingHorizontal: 12, paddingVertical: 6 },
  // Restliche Höhe gleichmäßig auf die Mahlzeiten verteilen
  meals: { flexGrow: 1, padding: 0, gap: 0, overflow: 'hidden', maxHeight: 520 },
  meal: { flexGrow: 1, flexShrink: 0, justifyContent: 'center', paddingVertical: 8, paddingHorizontal: 14 },
  mealCompact: { paddingVertical: 6 },
  mealTight: { paddingVertical: 3, paddingHorizontal: 10 },
});
