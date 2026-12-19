import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { BarChart, type BarDatum } from '@/components/ui/charts';
import { ScreenTransition } from '@/components/ui/screen-transition';
import { formatNumber, Section, Segmented, Separator } from '@/components/ui/primitives';
import { MaxContentWidth, Spacing } from '@/constants/theme';
import type { TrainingRow } from '@/db/schema';
import { addDays, formatDayLabel, isoWeekday, todayKey, type DateKey } from '@/domain/dates';
import { formatDuration, SPORT_INFO, SPORTS, type Sport } from '@/domain/training';
import { useTrainings } from '@/hooks/use-training';
import { useTheme } from '@/hooks/use-theme';

type Metric = 'load' | 'hours' | 'avgHr';
const WEEKS = 12;

const weekStart = (d: DateKey) => addDays(d, 1 - isoWeekday(d));
const short = (d: DateKey) => `${Number(d.slice(8))}.${Number(d.slice(5, 7))}.`;

function weekly(items: TrainingRow[], metric: Metric, today: DateKey): BarDatum[] {
  const first = addDays(weekStart(today), -7 * (WEEKS - 1));
  return Array.from({ length: WEEKS }, (_, i) => {
    const from = addDays(first, 7 * i);
    const to = addDays(from, 6);
    const inWeek = items.filter((t) => t.date >= from && t.date <= to);
    const n = inWeek.length;
    const hrs = inWeek.filter((t) => t.avgHr != null);
    const value =
      metric === 'load'
        ? inWeek.reduce((s, t) => s + (t.trimp ?? 0), 0)
        : metric === 'hours'
          ? inWeek.reduce((s, t) => s + t.durationS, 0) / 3600
          : hrs.length
            ? hrs.reduce((s, t) => s + (t.avgHr ?? 0), 0) / hrs.length
            : 0;
    const shown =
      metric === 'load'
        ? `${formatNumber(value)} TRIMP`
        : metric === 'hours'
          ? `${formatNumber(value, 1)} h`
          : value
            ? `Ø ${formatNumber(value)} bpm`
            : 'keine HF';
    return {
      key: from,
      label: short(from),
      value,
      detail: `Woche ab ${short(from)}: ${n} ${n === 1 ? 'Einheit' : 'Einheiten'} · ${shown}`,
    };
  });
}

export default function SportScreen() {
  const params = useLocalSearchParams<{ sport: string }>();
  const sport: Sport = (SPORTS as readonly string[]).includes(params.sport) ? (params.sport as Sport) : 'other';
  const items = useTrainings(sport);
  const theme = useTheme();
  const today = todayKey();
  const [metric, setMetric] = useState<Metric>('load');
  const info = SPORT_INFO[sport];

  const last4 = items.filter((t) => t.date > addDays(today, -28));
  const prev4 = items.filter((t) => t.date <= addDays(today, -28) && t.date > addDays(today, -56));
  const load = (xs: TrainingRow[]) => xs.reduce((s, t) => s + (t.trimp ?? 0), 0);
  const change = load(prev4) ? Math.round(((load(last4) - load(prev4)) / load(prev4)) * 100) : null;

  return (
    <ThemedView style={styles.flex}>
      <Stack.Screen options={{ title: `${info.emoji} ${info.label}` }} />
      <ScreenTransition kind="push">
        <ScrollView contentContainerStyle={styles.content}>
          <Section>
            <View style={styles.stats}>
              <View style={styles.stat}>
                <ThemedText type="footnote" themeColor="textSecondary">
                  Letzte 4 Wochen
                </ThemedText>
                <ThemedText type="headline" style={styles.tabular}>
                  {last4.length} Einheiten · {formatNumber(last4.reduce((s, t) => s + t.durationS, 0) / 3600, 1)} h
                </ThemedText>
              </View>
              <View style={styles.stat}>
                <ThemedText type="footnote" themeColor="textSecondary">
                  Last ggü. Vormonat
                </ThemedText>
                <ThemedText type="headline" style={styles.tabular}>
                  {change == null ? '–' : `${change > 0 ? '+' : change < 0 ? '−' : '±'}${Math.abs(change)} %`}
                </ThemedText>
              </View>
            </View>
          </Section>

          <Section
            title={`Verlauf · ${WEEKS} Wochen`}
            footer="Trainingslast (TRIMP) = Minuten in jeder HF-Zone × Zonennummer. Steigt sie Woche für Woche um mehr als 10–15 %, plane Erholung ein.">
            <Segmented
              options={[
                { value: 'load', label: 'Last' },
                { value: 'hours', label: 'Stunden' },
                { value: 'avgHr', label: 'Ø HF' },
              ]}
              value={metric}
              onChange={setMetric}
            />
            <BarChart data={weekly(items, metric, today)} />
          </Section>

          <Section title="Alle Einheiten" style={styles.list}>
            {items.length === 0 ? (
              <ThemedText themeColor="textSecondary" style={styles.empty}>
                Noch keine Einheiten.
              </ThemedText>
            ) : null}
            {items.map((t, i) => (
              <View key={t.id}>
                {i > 0 ? <Separator inset={Spacing.three} /> : null}
                <Pressable
                  accessibilityRole="button"
                  onPress={() => router.push({ pathname: '/training/[id]', params: { id: t.id } })}
                  style={({ pressed }) => [styles.row, { backgroundColor: pressed ? theme.fill : 'transparent' }]}>
                  <View style={styles.flex}>
                    <ThemedText type="headline">{formatDayLabel(t.date, today)}</ThemedText>
                    <ThemedText type="footnote" themeColor="textSecondary" style={styles.tabular}>
                      {formatDuration(t.durationS)}
                      {t.trimp != null ? ` · ${t.trimp} TRIMP` : ''}
                      {t.avgHr != null ? ` · Ø ${t.avgHr} bpm` : ''}
                      {t.kcalTotal != null ? ` · ${t.kcalTotal} kcal` : ''}
                    </ThemedText>
                    {t.assessment ? (
                      <ThemedText type="footnote" numberOfLines={1}>
                        {t.assessment.headline}
                      </ThemedText>
                    ) : null}
                  </View>
                  <ThemedText style={[styles.chevron, { color: theme.textSecondary }]}>›</ThemedText>
                </Pressable>
              </View>
            ))}
          </Section>
        </ScrollView>
      </ScreenTransition>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  tabular: { fontVariant: ['tabular-nums'] },
  content: { padding: Spacing.three, gap: Spacing.four, width: '100%', maxWidth: MaxContentWidth, alignSelf: 'center' },
  stats: { flexDirection: 'row', gap: Spacing.three },
  stat: { flex: 1, gap: 2 },
  list: { paddingVertical: 6, paddingHorizontal: 0, gap: 0, overflow: 'hidden' },
  empty: { padding: Spacing.three },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: Spacing.three, paddingVertical: 10 },
  chevron: { fontSize: 24, lineHeight: 28, fontWeight: 500 },
});
