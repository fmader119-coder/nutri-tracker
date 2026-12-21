import { router } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { DayTrainingCard } from '@/components/day-training-card';
import { MonthCalendar, PHASE_THEME } from '@/components/month-calendar';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Banner, Button, Card, formatNumber, Section, Separator } from '@/components/ui/primitives';
import { ScreenTransition } from '@/components/ui/screen-transition';
import { Glow } from '@/components/ui/surface';
import { MaxContentWidth, Spacing, TabBarClearance } from '@/constants/theme';
import { formatDayLabel, formatShortDate, isoWeekday, todayKey, type DateKey } from '@/domain/dates';
import { describeWarning } from '@/domain/goals';
import { phaseForDate, phaseWeek, weekSummary } from '@/domain/phases';
import { matchSessions, sessionsKcal } from '@/domain/training';
import { useDay, useDayPlanRows, useLoggedByDate, useTrainingRates } from '@/hooks/use-day';
import { selectDate, useSelectedDate } from '@/hooks/use-selected-date';
import { useTheme } from '@/hooks/use-theme';

const signed = (n: number) => `${n < 0 ? '−' : '+'}${formatNumber(Math.abs(n))}`;

export default function CalendarScreen() {
  const theme = useTheme();
  const date = useSelectedDate();
  const { day, sessions, training, trainingKcal, manualDelta, phases, bodyWeightKg } = useDay(date);
  const rates = useTrainingRates();
  const rows = useDayPlanRows();
  const phase = phaseForDate(phases, date);
  const week = phase ? phaseWeek(phase, date) : null;
  const logged = useLoggedByDate();
  const openKcal = sessionsKcal(training?.sessions.filter((_, i) => !sessions.done[i]));

  /** Geloggte und noch offene Einheiten; festgelegte Tage gehen vor, sonst gilt der Phasenplan. */
  const marks = (d: DateKey) => {
    const row = rows.get(d);
    const planned = row?.training
      ? row.training.sessions
      : row?.snapshot
        ? []
        : (phaseForDate(phases, d)?.plan[isoWeekday(d)] ?? []);
    const { done, extra } = matchSessions(planned, logged.get(d) ?? []);
    return { done: done.filter(Boolean).length + extra.length, open: done.filter((t) => !t).length };
  };

  const parts = [
    `${day.profileName} ${formatNumber(day.targets.energyKcal - day.energyDeltaKcal)}`,
    trainingKcal ? `Training\u00a0${signed(trainingKcal)}` : null,
    manualDelta ? `Anpassung\u00a0${signed(manualDelta)}` : null,
  ].filter(Boolean);

  return (
    <ThemedView style={styles.flex}>
      <Glow />
      <ScreenTransition kind="tab">
        <SafeAreaView style={styles.flex} edges={['top']}>
          <ScrollView contentContainerStyle={styles.content}>
            <View style={styles.titleRow}>
              <ThemedText type="largeTitle" accessibilityRole="header" style={styles.flex}>
                Kalender
              </ThemedText>
              {date !== todayKey() ? (
                <Button title="Heute" variant="ghost" compact onPress={() => selectDate(todayKey())} />
              ) : null}
            </View>

            <Card style={styles.calendar}>
              <MonthCalendar value={date} onChange={selectDate} phases={phases} marks={marks} />
            </Card>

            <Section title={formatDayLabel(date)}>
              <View style={styles.goalRow}>
                <View style={styles.flex}>
                  <ThemedText type="headline" style={styles.goal}>
                    {formatNumber(day.targets.energyKcal)} kcal
                  </ThemedText>
                  <ThemedText type="footnote" themeColor="textSecondary" style={styles.tabular}>
                    {parts.join(' · ')}
                  </ThemedText>
                </View>
                <Button
                  title="Anpassen"
                  variant="secondary"
                  compact
                  onPress={() => router.push({ pathname: '/day-profile', params: { date } })}
                />
              </View>
              {openKcal ? (
                <ThemedText type="footnote" themeColor="textSecondary" style={styles.tabular}>
                  Mit geplantem Training ca. {formatNumber(day.targets.energyKcal + openKcal)} kcal
                </ThemedText>
              ) : null}
              {phase && week ? (
                <View style={styles.phaseTag}>
                  <View style={[styles.swatch, { backgroundColor: theme[PHASE_THEME[phase.color]] }]} />
                  <ThemedText type="footnote">
                    {phase.name} · Woche {week.week} von {week.weeks}
                  </ThemedText>
                </View>
              ) : null}
              {day.targets.warnings.map((w, i) => (
                <Banner key={i}>{describeWarning(w)}</Banner>
              ))}
              <Button title="Tagebuch öffnen" onPress={() => router.navigate('/')} />
            </Section>

            <DayTrainingCard date={date} />

            <Section
              title="Trainingsphasen"
              style={styles.list}
              footer="Eine Phase gilt für einen Zeitraum und enthält deinen Wochenplan. Das kcal-Ziel steigt, sobald du eine Einheit geloggt hast. Außerhalb der Phasen gilt der Wochenplan in den Einstellungen.">
              {phases.map((p) => {
                const sum = weekSummary(p.plan, bodyWeightKg, rates);
                return (
                  <View key={p.id}>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`Phase ${p.name} bearbeiten`}
                      onPress={() => router.push({ pathname: '/phase/[id]', params: { id: p.id } })}
                      style={({ pressed }) => [styles.row, { backgroundColor: pressed ? theme.fill : 'transparent' }]}>
                      <View style={[styles.bar, { backgroundColor: theme[PHASE_THEME[p.color]] }]} />
                      <View style={styles.flex}>
                        <ThemedText type="headline" numberOfLines={1}>
                          {p.name}
                        </ThemedText>
                        <ThemedText type="footnote" themeColor="textSecondary" style={styles.tabular}>
                          {formatShortDate(p.startDate)} – {formatShortDate(p.endDate)}
                        </ThemedText>
                        <ThemedText type="footnote" themeColor="textSecondary" style={styles.tabular}>
                          {sum.count}× pro Woche · {formatNumber(sum.minutes / 60, 1)} h · Ø +
                          {formatNumber(sum.kcalPerDay)} kcal/Tag
                        </ThemedText>
                      </View>
                      <ThemedText style={[styles.chevron, { color: theme.textSecondary }]}>›</ThemedText>
                    </Pressable>
                    <Separator inset={34} />
                  </View>
                );
              })}
              <View style={styles.newPhase}>
                <Button
                  title="Neue Phase"
                  variant="secondary"
                  onPress={() => router.push({ pathname: '/phase/[id]', params: { id: 'new', date } })}
                />
              </View>
            </Section>
          </ScrollView>
        </SafeAreaView>
      </ScreenTransition>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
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
  titleRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 4, marginBottom: -Spacing.two },
  calendar: { paddingHorizontal: 10, paddingVertical: 12 },
  goalRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  goal: { fontSize: 24, lineHeight: 30, fontWeight: 700, fontVariant: ['tabular-nums'] },
  phaseTag: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  swatch: { width: 12, height: 12, borderRadius: 4 },
  list: { paddingVertical: 6, paddingHorizontal: 0, gap: 0, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: Spacing.three, paddingVertical: 10 },
  bar: { width: 4, alignSelf: 'stretch', borderRadius: 2 },
  chevron: { fontSize: 24, lineHeight: 28, fontWeight: 500 },
  newPhase: { paddingHorizontal: Spacing.three, paddingVertical: 10 },
});
