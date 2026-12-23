import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { MonthCalendar } from '@/components/month-calendar';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { BarChart, type BarDatum } from '@/components/ui/charts';
import { Chip, formatNumber, Section, Separator } from '@/components/ui/primitives';
import { ScreenTransition } from '@/components/ui/screen-transition';
import { Select } from '@/components/ui/select';
import { Fonts, MaxContentWidth, Spacing, TabBarClearance } from '@/constants/theme';
import { loadStatDays } from '@/data/stats';
import { db } from '@/db/client';
import { useLiveQuery } from '@/db/live';
import {
  bodyWeights,
  dayPlans,
  diaryEntries,
  goalProfiles,
  settings as settingsTable,
  nutritionHistory,
  trainingPhases,
  trainings,
} from '@/db/schema';
import {
  addDays,
  daysBetween,
  formatDayLabel,
  formatShortDate,
  isoWeekday,
  todayKey,
  WEEKDAY_SHORT_DE,
  type DateKey,
} from '@/domain/dates';
import { MEAL_LABEL_DE, visibleMeals } from '@/domain/diary';
import {
  mealAverages,
  pointLabel,
  previousRange,
  STAT_NUTRIENT_LABEL,
  STAT_NUTRIENTS,
  statSeries,
  statSummary,
  statUnit,
  statValue,
  type StatNutrient,
  type StatScope,
} from '@/domain/stats';
import { useProfiles } from '@/hooks/use-day';
import { selectDate } from '@/hooks/use-selected-date';
import { useTheme } from '@/hooks/use-theme';

const PERIODS = [
  { value: '7', label: 'Letzte 7 Tage' },
  { value: '14', label: 'Letzte 14 Tage' },
  { value: '30', label: 'Letzte 30 Tage' },
  { value: '90', label: 'Letzte 90 Tage' },
  { value: '365', label: 'Letzte 365 Tage' },
  { value: 'custom', label: 'Eigener Zeitraum' },
] as const;
type Period = (typeof PERIODS)[number]['value'];

export default function StatsScreen() {
  const theme = useTheme();
  const today = todayKey();
  const { settings } = useProfiles();
  const [nutrient, setNutrient] = useState<StatNutrient>('energy');
  const [scope, setScope] = useState<StatScope>('day');
  const [period, setPeriod] = useState<Period>('7');
  const [custom, setCustom] = useState({ from: addDays(today, -13), to: today });
  const [picking, setPicking] = useState<'from' | 'to' | null>(null);
  const [allDays, setAllDays] = useState(false);

  const { from, to } = period === 'custom' ? custom : { from: addDays(today, 1 - Number(period)), to: today };
  const before = previousRange(from, to);
  const days = useLiveQuery(
    () => loadStatDays(db, previousRange(from, to).from, to),
    [nutritionHistory, diaryEntries, dayPlans, goalProfiles, settingsTable, trainingPhases, trainings, bodyWeights],
  );

  const unit = statUnit(nutrient);
  const fmt = (n: number) => `${formatNumber(Math.round(n))} ${unit}`;
  const summary = statSummary(days, from, to, scope, nutrient, today);
  const previous = statSummary(days, before.from, before.to, scope, nutrient);
  const series = statSeries(days, from, to, scope, nutrient);
  const weekly = daysBetween(from, to) + 1 > 31;
  const short = series.length <= 7;
  const data: BarDatum[] = series.map((p) => ({
    key: p.from,
    label: short && !weekly ? WEEKDAY_SHORT_DE[isoWeekday(p.from)] : formatShortDate(p.from),
    value: p.value,
    target: p.target,
    detail:
      p.value == null
        ? `${pointLabel(p)}: nichts eingetragen`
        : `${pointLabel(p)}: ${weekly ? 'Ø ' : ''}${fmt(p.value)}${p.target ? ` · Ziel ${fmt(p.target)}` : ''}`,
  }));

  const inRange = [...days]
    .filter(([d, day]) => d >= from && statValue(day, scope, nutrient))
    .sort(([a], [b]) => (a < b ? 1 : -1));
  const meals = mealAverages(days, from, to, nutrient, today).filter(
    (m) => m.meal !== 'snack2' || settings.mealPlan.secondSnack || m.average > 0,
  );
  const mealTotal = meals.reduce((s, m) => s + m.average, 0);
  const mealMax = Math.max(1, ...meals.map((m) => Math.max(m.average, m.target)));

  const pick = (date: DateKey) => {
    const day = date > today ? today : date;
    // Vertauschte Grenzen still korrigieren
    setCustom((c) =>
      picking === 'from' ? { from: day, to: day > c.to ? day : c.to } : { from: day < c.from ? day : c.from, to: day },
    );
    setPicking(null);
  };

  return (
    <ThemedView style={styles.flex}>
      <ScreenTransition kind="tab">
        <SafeAreaView style={styles.flex} edges={['top']}>
          <ScrollView contentContainerStyle={styles.content}>
            <ThemedText type="largeTitle" accessibilityRole="header" style={styles.title}>
              Statistik
            </ThemedText>

            <View style={styles.filters}>
              <View style={styles.selects}>
                <Select
                  hideLabel
                  label="Nährwert"
                  value={nutrient}
                  onChange={setNutrient}
                  options={STAT_NUTRIENTS.map((n) => ({ value: n, label: STAT_NUTRIENT_LABEL[n] }))}
                />
                <Select<StatScope>
                  hideLabel
                  label="Bereich"
                  value={scope}
                  onChange={setScope}
                  options={[
                    { value: 'day', label: 'Ganzer Tag' },
                    ...visibleMeals(settings.mealPlan).map((m) => ({ value: m, label: MEAL_LABEL_DE[m] })),
                  ]}
                />
              </View>
              <View style={styles.selects}>
                <Select hideLabel label="Zeitraum" value={period} onChange={setPeriod} options={PERIODS} />
              </View>
              {period === 'custom' ? (
                <>
                  <View style={styles.dates}>
                    <Chip
                      label={`Von ${formatShortDate(custom.from)}`}
                      selected={picking === 'from'}
                      onPress={() => setPicking(picking === 'from' ? null : 'from')}
                    />
                    <Chip
                      label={`Bis ${formatShortDate(custom.to)}`}
                      selected={picking === 'to'}
                      onPress={() => setPicking(picking === 'to' ? null : 'to')}
                    />
                  </View>
                  {picking ? <MonthCalendar key={picking} value={custom[picking]} onChange={pick} /> : null}
                </>
              ) : null}
            </View>

            <Section
              title={`${STAT_NUTRIENT_LABEL[nutrient]} · ${scope === 'day' ? 'Ganzer Tag' : MEAL_LABEL_DE[scope]}`}
              footer={
                summary.average == null
                  ? undefined
                  : `Durchschnitt aus ${summary.days} ${summary.days === 1 ? 'Tag' : 'Tagen'} mit Einträgen${inRange[0]?.[0] === today && to === today && summary.days > 0 && inRange.length > 1 ? ', ohne heute' : ''}.${weekly ? ' Ein Balken ist der Durchschnitt einer Woche.' : ''}`
              }>
              {summary.average != null ? (
                <>
                  <View style={styles.facts}>
                    <View style={styles.flex}>
                      <ThemedText style={styles.big}>{`Ø ${fmt(summary.average)}`}</ThemedText>
                      <ThemedText type="footnote" themeColor="textSecondary">
                        {summary.target
                          ? `Ziel ${fmt(summary.target)} · an ${summary.onTarget} von ${summary.targetDays} Tagen getroffen (±10 %)`
                          : 'pro Tag'}
                      </ThemedText>
                      <ThemedText type="footnote" themeColor="textSecondary">
                        {previous.average != null
                          ? `${change(summary.average - previous.average, fmt)} gegenüber ${formatShortDate(before.from)} – ${formatShortDate(before.to)}`
                          : 'Für den Zeitraum davor gibt es keine Einträge.'}
                      </ThemedText>
                    </View>
                  </View>
                  <BarChart key={`${from}${to}`} data={data} height={190} allLabels={short} />
                  <View style={styles.legend}>
                    <View style={[styles.legendBar, { backgroundColor: theme.chart }]} />
                    <ThemedText type="footnote" themeColor="textSecondary">
                      Gegessen
                    </ThemedText>
                    {summary.target ? (
                      <>
                        <View style={[styles.legendLine, { backgroundColor: theme.text }]} />
                        <ThemedText type="footnote" themeColor="textSecondary">
                          Ziel
                        </ThemedText>
                      </>
                    ) : null}
                  </View>
                </>
              ) : (
                <ThemedText themeColor="textSecondary">In diesem Zeitraum ist noch nichts eingetragen.</ThemedText>
              )}
            </Section>

            {mealTotal > 0 ? (
              <Section title="Mahlzeiten im Vergleich" footer="Durchschnitt pro Tag; der Strich zeigt das Ziel.">
                {meals.map((m) => (
                  <View
                    key={m.meal}
                    style={styles.mealRow}
                    accessible
                    accessibilityLabel={`${MEAL_LABEL_DE[m.meal]}: ${fmt(m.average)}, Ziel ${fmt(m.target)}`}>
                    <View style={styles.mealHead}>
                      <ThemedText type={scope === m.meal ? 'headline' : 'default'} style={styles.flex}>
                        {MEAL_LABEL_DE[m.meal]}
                      </ThemedText>
                      <ThemedText type="footnote" themeColor="textSecondary" style={styles.tabular}>
                        {mealTotal > 0 ? `${Math.round((m.average / mealTotal) * 100)} %` : ''}
                      </ThemedText>
                      <ThemedText type="headline" style={[styles.tabular, styles.mealValue]}>
                        {fmt(m.average)}
                      </ThemedText>
                    </View>
                    <View style={styles.mealTrack}>
                      <View
                        style={[
                          styles.mealBar,
                          { width: `${(m.average / mealMax) * 100}%`, backgroundColor: theme.chart },
                        ]}
                      />
                      {m.target > 0 ? (
                        <View
                          style={[
                            styles.mealTarget,
                            { left: `${Math.min(99.4, (m.target / mealMax) * 100)}%`, backgroundColor: theme.text },
                          ]}
                        />
                      ) : null}
                    </View>
                  </View>
                ))}
              </Section>
            ) : null}

            {inRange.length ? (
              <Section title="Einzelne Tage" style={styles.list}>
                {inRange.slice(0, allDays ? undefined : 7).map(([date, day], i) => {
                  const p = statValue(day, scope, nutrient)!;
                  return (
                    <View key={date}>
                      {i > 0 ? <Separator inset={16} /> : null}
                      <Pressable
                        accessibilityRole="button"
                        disabled={day.imported}
                        accessibilityLabel={`${formatDayLabel(date)}: ${fmt(p.consumed)}${day.imported ? ', importiert' : ` von ${fmt(p.target)}. Im Tagebuch öffnen`}`}
                        onPress={() => {
                          selectDate(date);
                          router.navigate('/');
                        }}
                        style={({ pressed }) => [
                          styles.dayRow,
                          { backgroundColor: pressed ? theme.fill : 'transparent' },
                        ]}>
                        <ThemedText style={styles.flex}>
                          {formatDayLabel(date)}
                          {date.slice(0, 4) !== today.slice(0, 4) ? ` ${date.slice(0, 4)}` : ''}
                        </ThemedText>
                        <ThemedText type="headline" style={styles.tabular}>
                          {fmt(p.consumed)}
                        </ThemedText>
                        <ThemedText type="footnote" themeColor="textSecondary" style={[styles.tabular, styles.ratio]}>
                          {p.target > 0 ? `${Math.round(p.ratio * 100)} %` : day.imported ? 'Health' : '–'}
                        </ThemedText>
                      </Pressable>
                    </View>
                  );
                })}
                {inRange.length > 7 ? (
                  <>
                    <Separator inset={16} />
                    <Pressable accessibilityRole="button" onPress={() => setAllDays(!allDays)} style={styles.dayRow}>
                      <ThemedText type="headline" style={{ color: theme.accentText }}>
                        {allDays ? 'Weniger anzeigen' : `Alle ${inRange.length} Tage anzeigen`}
                      </ThemedText>
                    </Pressable>
                  </>
                ) : null}
              </Section>
            ) : null}

            <Section
              style={styles.list}
              footer="Kalorien und Makros früherer Tage, die eine andere App in Health geschrieben hat.">
              <Pressable
                accessibilityRole="button"
                onPress={() => router.push('/nutrition-import')}
                style={styles.dayRow}>
                <ThemedText type="headline" style={[styles.flex, { color: theme.accentText }]}>
                  Alte Werte aus Apple Health
                </ThemedText>
                <ThemedText themeColor="textSecondary">›</ThemedText>
              </Pressable>
            </Section>
          </ScrollView>
        </SafeAreaView>
      </ScreenTransition>
    </ThemedView>
  );
}

const change = (diff: number, fmt: (n: number) => string) =>
  Math.round(diff) === 0 ? 'Unverändert' : `${fmt(Math.abs(diff))} ${diff > 0 ? 'mehr' : 'weniger'}`;

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  tabular: { fontVariant: ['tabular-nums'] },
  content: {
    paddingHorizontal: Spacing.three,
    paddingTop: Spacing.two,
    paddingBottom: TabBarClearance,
    gap: Spacing.four,
    width: '100%',
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
  },
  title: { paddingHorizontal: 4, marginBottom: -Spacing.two },
  filters: { gap: 8 },
  selects: { flexDirection: 'row', gap: 10 },
  dates: { flexDirection: 'row', gap: Spacing.two, paddingTop: Spacing.one },
  facts: { flexDirection: 'row', paddingBottom: Spacing.one },
  big: { fontFamily: Fonts.rounded, fontSize: 34, lineHeight: 40, fontWeight: 700, letterSpacing: -0.5 },
  legend: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  legendBar: { width: 10, height: 10, borderRadius: 3 },
  legendLine: { width: 14, height: 2, marginLeft: 10, opacity: 0.75 },
  mealRow: { gap: 5, paddingVertical: 3 },
  mealHead: { flexDirection: 'row', alignItems: 'baseline', gap: Spacing.two },
  mealValue: { minWidth: 84, textAlign: 'right' },
  mealTrack: { height: 12, justifyContent: 'center' },
  mealBar: { height: 8, borderTopRightRadius: 4, borderBottomRightRadius: 4 },
  mealTarget: { position: 'absolute', width: 2, top: 0, bottom: 0, opacity: 0.75 },
  list: { paddingVertical: 4, paddingHorizontal: 0, gap: 0, overflow: 'hidden' },
  dayRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 46, paddingHorizontal: Spacing.three },
  ratio: { width: 48, textAlign: 'right' },
});
