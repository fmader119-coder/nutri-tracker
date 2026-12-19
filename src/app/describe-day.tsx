import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, TextInput, View } from 'react-native';

import { SessionRow } from '@/components/day-training-card';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { ScreenTransition } from '@/components/ui/screen-transition';
import { Banner, Button, formatNumber, Section, Segmented, Separator } from '@/components/ui/primitives';
import { MaxContentWidth, Spacing } from '@/constants/theme';
import { ClaudeError, describeTrainingDay, type ParsedDay } from '@/ai/claude';
import { setDayTraining } from '@/data/day-plans';
import { db } from '@/db/client';
import { isDateKey, todayKey } from '@/domain/dates';
import { estimateDay, INTENSITIES, INTENSITY_LABEL, type Intensity } from '@/domain/training';
import { useBodyWeight } from '@/hooks/use-day';
import { useLocalValue, useTemplates, useTrainingRates } from '@/hooks/use-training';
import { useTheme } from '@/hooks/use-theme';

const EXAMPLES = [
  'Vormittag 2 h Klettern im Vorstieg, nachmittags 1 h Kraft (Klimmzüge, Kreuzheben)',
  'Morgens Bouldern am Limit, abends lockere 40 min Laufen',
  'Nur Fingerboard 30 min und Mobility',
];

export default function DescribeDayScreen() {
  const params = useLocalSearchParams<{ date?: string }>();
  const date = params.date && isDateKey(params.date) ? params.date : todayKey();
  const theme = useTheme();
  const apiKey = useLocalValue('anthropicApiKey');
  const templates = useTemplates();
  const weight = useBodyWeight(date);
  const rates = useTrainingRates();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [parsed, setParsed] = useState<ParsedDay | null>(null);

  const analyze = async () => {
    setBusy(true);
    setError(null);
    try {
      setParsed(await describeTrainingDay(apiKey ?? '', text, { templates }));
    } catch (e) {
      setError(e instanceof ClaudeError ? e.message : `Unerwarteter Fehler: ${(e as Error).message}`);
    } finally {
      setBusy(false);
    }
  };

  const est = parsed ? estimateDay(parsed.sessions, weight, rates) : null;

  const setIntensity = (i: number, intensity: Intensity) =>
    parsed && setParsed({ ...parsed, sessions: parsed.sessions.map((s, k) => (k === i ? { ...s, intensity } : s)) });

  const save = () => {
    if (!parsed || !est) return;
    setDayTraining(db, date, {
      label: parsed.label,
      source: 'ai',
      sessions: est.sessions,
      rationale: parsed.rationale,
    });
    router.back();
  };

  return (
    <ThemedView style={styles.flex}>
      <ScreenTransition kind="modal">
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          {!apiKey ? (
            <Section footer="Claude versteht deine Beschreibung. Dafür brauchst du einen eigenen API-Schlüssel – er bleibt nur auf diesem Gerät.">
              <Button title="Claude einrichten" onPress={() => router.push('/claude-settings')} />
            </Section>
          ) : null}

          <Section title="Was steht heute an?">
            <TextInput
              value={text}
              onChangeText={setText}
              multiline
              placeholder={EXAMPLES[0]}
              placeholderTextColor={theme.textSecondary}
              accessibilityLabel="Beschreibung des Trainingstags"
              style={[styles.input, { backgroundColor: theme.fill, color: theme.text }]}
            />
            <View style={styles.examples}>
              {EXAMPLES.map((e) => (
                <ThemedText
                  key={e}
                  type="footnote"
                  style={{ color: theme.accentText }}
                  accessibilityRole="button"
                  onPress={() => setText(e)}>
                  „{e}“
                </ThemedText>
              ))}
            </View>
            <Button
              title={busy ? 'Claude denkt nach …' : 'Auswerten'}
              onPress={analyze}
              disabled={busy || !text.trim() || !apiKey}
              icon={busy ? <ActivityIndicator color={theme.onAccent} /> : undefined}
            />
            {error ? <Banner>{error}</Banner> : null}
          </Section>

          {parsed && est ? (
            <Section
              title="Vorschlag"
              footer={`${parsed.rationale} Die kcal rechnet die App: ${
                Object.keys(rates).length ? 'eigene Werte aus deinen FIT-Trainings, sonst ' : ''
              }MET-Werte × ${formatNumber(weight ?? 75, 1)} kg.`}>
              <View style={styles.headRow}>
                <ThemedText type="headline" style={styles.flex}>
                  {parsed.label}
                </ThemedText>
                <ThemedText type="headline" style={styles.tabular}>
                  +{formatNumber(est.totalKcal)} kcal
                </ThemedText>
              </View>
              {est.sessions.length === 0 ? (
                <ThemedText themeColor="textSecondary">Kein Training erkannt – Ruhetag.</ThemedText>
              ) : null}
              {est.sessions.map((s, i) => (
                <View key={i} style={styles.sessionBlock}>
                  <Separator />
                  <SessionRow s={s} />
                  <Segmented
                    options={INTENSITIES.map((v) => ({ value: v, label: INTENSITY_LABEL[v] }))}
                    value={s.intensity}
                    onChange={(v) => setIntensity(i, v)}
                  />
                </View>
              ))}
              <Button title="Ins Tagesziel übernehmen" onPress={save} />
            </Section>
          ) : null}
        </ScrollView>
      </ScreenTransition>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  tabular: { fontVariant: ['tabular-nums'] },
  content: {
    padding: Spacing.three,
    gap: Spacing.four,
    width: '100%',
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
  },
  input: { minHeight: 110, borderRadius: 12, padding: 12, fontSize: 17, textAlignVertical: 'top' },
  examples: { gap: 6 },
  headRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  sessionBlock: { gap: Spacing.two },
});
