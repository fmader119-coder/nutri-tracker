import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { hasAi, useAi } from '@/ai';
import { analyzeTraining } from '@/ai/analysis';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { NavButton } from '@/components/ui/nav-button';
import { Banner, Button, Chip, formatNumber, Section, TextField } from '@/components/ui/primitives';
import { ScreenTransition } from '@/components/ui/screen-transition';
import { MaxContentWidth, Spacing } from '@/constants/theme';
import { pickFit } from '@/data/fit-import';
import { logTraining } from '@/data/training-log';
import { db } from '@/db/client';
import { formatDayLabel, isDateKey, toDateKey, todayKey } from '@/domain/dates';
import type { FitSummary } from '@/domain/fit';
import {
  estimateLogged,
  formatDuration,
  RPE_LABEL,
  SPORT_INFO,
  SPORTS,
  WATCH_FACTOR,
  watchNet,
} from '@/domain/training';
import { useDay, useTrainingRates } from '@/hooks/use-day';
import { useTraining } from '@/hooks/use-training';
import { useTheme } from '@/hooks/use-theme';

const MINUTES = [30, 45, 60, 90, 120];
const RPE_ROWS = [
  [1, 2, 3, 4, 5],
  [6, 7, 8, 9, 10],
];

/** Eine Einheit loggen: Dauer und RPE sind Pflicht, eine FIT-Datei macht die kcal genauer. */
export default function LogTrainingScreen() {
  const params = useLocalSearchParams<{ date?: string; planIndex?: string; id?: string }>();
  const date = params.date && isDateKey(params.date) ? params.date : todayKey();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const ai = useAi();
  const { training, bodyWeightKg } = useDay(date);
  const rates = useTrainingRates();
  const existing = useTraining(params.id ?? '');
  const planIndex = params.planIndex != null ? Number(params.planIndex) : (existing?.planIndex ?? null);
  const planned = planIndex != null ? training?.sessions[planIndex] : undefined;

  const [sport, setSport] = useState(existing?.sport ?? planned?.sport ?? 'climbing');
  const [minutes, setMinutes] = useState(
    existing ? Math.max(5, Math.round(existing.durationS / 60)) : (planned?.minutes ?? 60),
  );
  const [rpe, setRpe] = useState<number | null>(existing?.rpe ?? null);
  const [note, setNote] = useState(existing?.note ?? '');
  const [fit, setFit] = useState<FitSummary | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Mit Datei gelten Dauer und kcal der Uhr
  const measured = fit ?? (existing?.source === 'fit' ? existing : null);
  const duration = measured ? measured.durationS / 60 : minutes;
  const watch =
    measured?.kcalTotal != null ? watchNet(measured.kcalTotal, measured.durationS, bodyWeightKg, sport) : null;
  const kcal =
    watch ?? (rpe != null ? estimateLogged({ sport, minutes: duration, rpe }, bodyWeightKg, rates).kcal : null);
  const fitDate = fit ? toDateKey(new Date(fit.startedAt)) : date;

  const attach = async () => {
    setBusy(true);
    setError(null);
    try {
      const summary = await pickFit(db, date);
      if (!summary) return;
      setFit(summary);
      // Die Uhr kennt Bouldern/Klettern nicht immer – die geplante Sportart hat Vorrang
      if (!planned && !existing && summary.sport !== 'other') setSport(summary.sport);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const save = () => {
    if (rpe == null) return;
    try {
      const id = logTraining(db, { id: existing?.id, date, sport, minutes, rpe, note, planIndex, fit });
      // Läuft im Hintergrund weiter; bis dahin zählen die kcal der Uhr
      if (measured && hasAi()) void analyzeTraining(id);
      router.back();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <ThemedView style={styles.flex}>
      <Stack.Screen options={{ title: existing?.rpe != null ? 'Training bearbeiten' : 'Training loggen' }} />
      <ScreenTransition kind="modal">
        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + Spacing.five }]}>
          <Section
            title={`Sportart · ${formatDayLabel(date)}`}
            footer={planned ? `Geplant: ${SPORT_INFO[planned.sport].label}, ${planned.minutes} min` : undefined}>
            <View style={styles.chips}>
              {SPORTS.map((s) => (
                <Chip
                  key={s}
                  label={`${SPORT_INFO[s].emoji} ${SPORT_INFO[s].label}`}
                  selected={sport === s}
                  onPress={() => setSport(s)}
                />
              ))}
            </View>
          </Section>

          <Section
            title="FIT-Datei (optional)"
            footer={
              ai.provider
                ? `Nach dem Speichern wertet ${ai.name} die Datei kurz aus und passt die kcal dieser Einheit an.`
                : 'Ohne KI-Schlüssel zählen die kcal der Uhr. Mit Schlüssel wertet Gemini die Datei genauer aus.'
            }>
            {measured ? (
              <View>
                <ThemedText type="headline">
                  {formatDuration(measured.durationS)}
                  {measured.kcalTotal != null ? ` · ${formatNumber(measured.kcalTotal)} kcal laut Uhr` : ''}
                </ThemedText>
                {measured.avgHr != null ? (
                  <ThemedText type="footnote" themeColor="textSecondary">
                    Ø {measured.avgHr} bpm{measured.maxHr != null ? ` · max. ${measured.maxHr} bpm` : ''}
                  </ThemedText>
                ) : null}
              </View>
            ) : null}
            {fitDate !== date ? (
              <Banner>
                Datei von: {formatDayLabel(fitDate)}. Gezählt wird das Training für: {formatDayLabel(date)}.
              </Banner>
            ) : null}
            {fit ? (
              <Button title="Datei entfernen" variant="danger" compact onPress={() => setFit(null)} />
            ) : existing?.source === 'fit' ? null : (
              <Button
                title={busy ? 'Wird gelesen …' : 'FIT-Datei anhängen'}
                variant="secondary"
                onPress={attach}
                disabled={busy}
              />
            )}
            {!ai.provider ? (
              <Button title="KI einrichten" variant="ghost" compact onPress={() => router.push('/ai-settings')} />
            ) : null}
          </Section>

          {measured ? null : (
            <Section title="Dauer">
              <View style={styles.minutes}>
                <NavButton label="−" a11y="5 Minuten kürzer" onPress={() => setMinutes(Math.max(5, minutes - 5))} />
                <ThemedText style={styles.minutesValue}>{minutes} min</ThemedText>
                <NavButton label="+" a11y="5 Minuten länger" onPress={() => setMinutes(Math.min(600, minutes + 5))} />
              </View>
              <View style={styles.chips}>
                {MINUTES.map((m) => (
                  <Chip
                    key={m}
                    label={`${m}`}
                    accessibilityLabel={`${m} Minuten`}
                    selected={minutes === m}
                    onPress={() => setMinutes(m)}
                  />
                ))}
              </View>
            </Section>
          )}

          <Section title="Wie anstrengend war es? (RPE)" footer="1 = sehr leicht, 10 = maximal">
            {RPE_ROWS.map((row) => (
              <View key={row[0]} style={styles.rpeRow}>
                {row.map((n) => {
                  const selected = rpe === n;
                  return (
                    <Pressable
                      key={n}
                      accessibilityRole="button"
                      accessibilityLabel={`RPE ${n}, ${RPE_LABEL[n]}`}
                      accessibilityState={{ selected }}
                      onPress={() => setRpe(n)}
                      style={({ pressed }) => [
                        styles.rpe,
                        { backgroundColor: selected ? theme.accent : theme.fill, opacity: pressed ? 0.7 : 1 },
                      ]}>
                      <ThemedText type="headline" style={{ color: selected ? theme.onAccent : theme.text }}>
                        {n}
                      </ThemedText>
                    </Pressable>
                  );
                })}
              </View>
            ))}
            <ThemedText type="small" themeColor="textSecondary" style={styles.rpeLabel}>
              {rpe != null ? `${rpe} – ${RPE_LABEL[rpe]}` : 'Bitte auswählen'}
            </ThemedText>
          </Section>

          <Section title="Notiz (optional)">
            <TextField value={note} onChangeText={setNote} placeholder="z. B. Projekt 7b, 3 Versuche" />
          </Section>

          <View style={styles.result}>
            <ThemedText type="headline" style={styles.tabular}>
              {kcal != null ? `+${formatNumber(kcal)} kcal fürs Tagesziel` : 'Wähle RPE, dann siehst du die kcal'}
            </ThemedText>
            {kcal != null ? (
              <ThemedText type="footnote" themeColor="textSecondary">
                {watch != null
                  ? WATCH_FACTOR[sport]
                    ? 'laut Uhr, ohne Ruheumsatz, fürs Klettern um 30 % gekürzt'
                    : 'laut Uhr, ohne Ruheumsatz'
                  : 'geschätzt aus Dauer und RPE'}
              </ThemedText>
            ) : null}
          </View>
          {error ? <Banner>{error}</Banner> : null}
          <Button title="Speichern" onPress={save} disabled={rpe == null || busy} />
        </ScrollView>
      </ScreenTransition>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  tabular: { fontVariant: ['tabular-nums'] },
  content: { padding: Spacing.three, gap: Spacing.four, width: '100%', maxWidth: MaxContentWidth, alignSelf: 'center' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  minutes: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: Spacing.three },
  minutesValue: {
    fontSize: 28,
    lineHeight: 34,
    fontWeight: 700,
    minWidth: 130,
    textAlign: 'center',
    fontVariant: ['tabular-nums'],
  },
  rpeRow: { flexDirection: 'row', gap: Spacing.two },
  rpe: { flex: 1, minHeight: 46, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  rpeLabel: { textAlign: 'center' },
  result: { alignItems: 'center', gap: 2 },
});
