import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { LineChart } from '@/components/ui/charts';
import { NavButton } from '@/components/ui/nav-button';
import {
  Banner,
  Button,
  formatNumber,
  NumberField,
  parseNumber,
  Section,
  Segmented,
  Separator,
} from '@/components/ui/primitives';
import { ScreenTransition } from '@/components/ui/screen-transition';
import { Fonts, MaxContentWidth, Spacing, TabBarClearance } from '@/constants/theme';
import { deleteWeight, setWeight, weightsQuery } from '@/data/weights';
import { db } from '@/db/client';
import { useLiveQuery } from '@/db/live';
import { bodyWeights } from '@/db/schema';
import {
  addDays,
  daysBetween,
  formatDayLabel,
  formatLongDate,
  formatShortDate,
  todayKey,
  type DateKey,
} from '@/domain/dates';
import { useTheme } from '@/hooks/use-theme';

const RANGES = [
  { value: '30', label: '30 Tage' },
  { value: '90', label: '90 Tage' },
  { value: '365', label: '1 Jahr' },
  { value: 'all', label: 'Alles' },
] as const;
type Range = (typeof RANGES)[number]['value'];

const EPOCH = '2000-01-01';
const kg = (n: number) => `${formatNumber(n, 1)} kg`;
const signed = (n: number) => `${n > 0.04 ? '+' : n < -0.04 ? '−' : '±'}${formatNumber(Math.abs(n), 1)} kg`;
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

export default function WeightScreen() {
  const theme = useTheme();
  const today = todayKey();
  const rows = useLiveQuery(() => weightsQuery(db).all(), [bodyWeights]);
  const [date, setDate] = useState<DateKey>(today);
  const [range, setRange] = useState<Range>('30');
  const [all, setAll] = useState(false);

  const current = rows.find((r) => r.date === date);
  const shown = range === 'all' ? rows : rows.filter((r) => r.date > addDays(today, -Number(range)));
  const last = rows.at(-1);
  const week = rows.filter((r) => r.date > addDays(today, -7)).map((r) => r.weightKg);
  const values = shown.map((r) => r.weightKg);
  const span = values.length ? Math.max(...values) - Math.min(...values) : 0;
  const recent = rows.toReversed();

  return (
    <ThemedView style={styles.flex}>
      <ScreenTransition kind="tab">
        <SafeAreaView style={styles.flex} edges={['top']}>
          <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
            <ThemedText type="largeTitle" accessibilityRole="header" style={styles.title}>
              Gewicht
            </ThemedText>

            <Section>
              <View style={styles.row}>
                <View style={styles.flex}>
                  <ThemedText type="headline">{formatDayLabel(date)}</ThemedText>
                  <ThemedText type="footnote" themeColor="textSecondary">
                    {formatLongDate(date)}
                  </ThemedText>
                </View>
                <NavButton label="‹" a11y="Vorheriger Tag" onPress={() => setDate(addDays(date, -1))} />
                <NavButton
                  label="›"
                  a11y="Nächster Tag"
                  disabled={date >= today}
                  onPress={() => setDate(addDays(date, 1))}
                />
              </View>
              <WeightForm
                key={`${date}:${current?.weightKg ?? ''}`}
                date={date}
                saved={current?.weightKg}
                hint={rows.findLast((r) => r.date <= date)?.weightKg}
              />
            </Section>

            <Section title="Verlauf">
              {last ? (
                <View style={styles.facts}>
                  <View style={styles.flex}>
                    <ThemedText style={styles.big}>{kg(last.weightKg)}</ThemedText>
                    <ThemedText type="footnote" themeColor="textSecondary">
                      {last.date === today ? 'Heute gewogen' : `Zuletzt gewogen: ${formatDayLabel(last.date)}`}
                    </ThemedText>
                  </View>
                  <View>
                    <Fact
                      label={RANGES.find((r) => r.value === range)!.label}
                      value={values.length > 1 ? signed(values[values.length - 1] - values[0]) : '–'}
                    />
                    <Fact label="Ø 7 Tage" value={week.length ? kg(mean(week)) : '–'} />
                  </View>
                </View>
              ) : null}
              <Segmented options={RANGES} value={range} onChange={setRange} />
              {shown.length > 1 ? (
                <LineChart
                  dots
                  height={200}
                  step={span < 6 ? 1 : span < 15 ? 2 : 5}
                  points={shown.map((r) => [daysBetween(EPOCH, r.date), r.weightKg])}
                  formatX={(x) => formatShortDate(addDays(EPOCH, x))}
                  formatY={kg}
                />
              ) : (
                <ThemedText type="small" themeColor="textSecondary">
                  {rows.length > 1
                    ? 'In diesem Zeitraum gibt es weniger als zwei Einträge.'
                    : 'Ab zwei eingetragenen Tagen siehst du hier deinen Verlauf.'}
                </ThemedText>
              )}
            </Section>

            {recent.length ? (
              <Section title="Einträge" style={styles.list}>
                {recent.slice(0, all ? undefined : 7).map((r, i) => {
                  const before = recent[i + 1];
                  return (
                    <View key={r.date}>
                      {i > 0 ? <Separator inset={16} /> : null}
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`${formatLongDate(r.date)}: ${kg(r.weightKg)}. Bearbeiten`}
                        onPress={() => setDate(r.date)}
                        style={({ pressed }) => [
                          styles.entry,
                          { backgroundColor: pressed || r.date === date ? theme.fill : 'transparent' },
                        ]}>
                        <ThemedText style={styles.flex}>{formatDayLabel(r.date)}</ThemedText>
                        {before ? (
                          <ThemedText type="footnote" themeColor="textSecondary" style={styles.tabular}>
                            {signed(r.weightKg - before.weightKg)}
                          </ThemedText>
                        ) : null}
                        <ThemedText type="headline" style={[styles.tabular, styles.value]}>
                          {kg(r.weightKg)}
                        </ThemedText>
                      </Pressable>
                    </View>
                  );
                })}
                {recent.length > 7 ? (
                  <>
                    <Separator inset={16} />
                    <Pressable accessibilityRole="button" onPress={() => setAll(!all)} style={styles.entry}>
                      <ThemedText type="headline" style={{ color: theme.accentText }}>
                        {all ? 'Weniger anzeigen' : `Alle ${recent.length} anzeigen`}
                      </ThemedText>
                    </Pressable>
                  </>
                ) : null}
              </Section>
            ) : null}

            <Section
              style={styles.list}
              footer="Das aktuelle Gewicht gilt auch für Ziele in g/kg und die Trainings-kcal.">
              <Pressable accessibilityRole="button" onPress={() => router.push('/weight-import')} style={styles.entry}>
                <ThemedText type="headline" style={[styles.flex, { color: theme.accentText }]}>
                  Von Xiaomi-Waage importieren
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

function WeightForm({ date, saved, hint }: { date: DateKey; saved?: number; hint?: number }) {
  const [text, setText] = useState(saved != null ? String(saved).replace('.', ',') : '');
  const [error, setError] = useState<string | null>(null);

  const save = () => {
    const value = parseNumber(text);
    try {
      if (value === undefined) throw new Error('Bitte ein Gewicht eingeben.');
      setWeight(db, date, value);
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <>
      <View style={styles.row}>
        <View style={styles.flex}>
          <NumberField
            value={text}
            onChangeText={setText}
            unit="kg"
            placeholder={hint != null ? `zuletzt ${formatNumber(hint, 1)}` : 'z. B. 72,5'}
          />
        </View>
        <Button title={saved != null ? 'Ändern' : 'Speichern'} compact onPress={save} disabled={!text.trim()} />
      </View>
      {error ? <Banner>{error}</Banner> : null}
      {saved != null ? (
        <Button title="Eintrag löschen" variant="danger" compact onPress={() => deleteWeight(db, date)} />
      ) : null}
    </>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.fact}>
      <ThemedText type="footnote" themeColor="textSecondary">
        {label}
      </ThemedText>
      <ThemedText type="smallBold" style={[styles.tabular, styles.factValue]}>
        {value}
      </ThemedText>
    </View>
  );
}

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
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  facts: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, paddingBottom: Spacing.one },
  big: { fontFamily: Fonts.rounded, fontSize: 40, lineHeight: 46, fontWeight: 700, letterSpacing: -0.5 },
  fact: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'flex-end', gap: 6 },
  factValue: { minWidth: 62, textAlign: 'right' },
  list: { paddingVertical: 4, paddingHorizontal: 0, gap: 0, overflow: 'hidden' },
  entry: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 46, paddingHorizontal: Spacing.three },
  value: { minWidth: 76, textAlign: 'right' },
});
