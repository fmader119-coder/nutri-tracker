import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { LineChart, ZoneBars } from '@/components/ui/charts';
import { ScreenTransition } from '@/components/ui/screen-transition';
import { Banner, Button, Chip, formatNumber, Section, TextField } from '@/components/ui/primitives';
import { MaxContentWidth, Spacing } from '@/constants/theme';
import { useAi } from '@/ai';
import { analyzeTraining, useAnalysis } from '@/ai/analysis';
import { KCAL_SOURCE_LABEL } from '@/components/day-training-card';
import { removeTraining } from '@/data/training-log';
import { updateTraining } from '@/data/trainings';
import { db } from '@/db/client';
import { formatDayLabel } from '@/domain/dates';
import { formatDuration, RPE_LABEL, SPORT_INFO, SPORTS } from '@/domain/training';
import { useTraining } from '@/hooks/use-training';
import { useTheme } from '@/hooks/use-theme';

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.stat}>
      <ThemedText type="footnote" themeColor="textSecondary">
        {label}
      </ThemedText>
      <ThemedText type="headline" style={styles.tabular}>
        {value}
      </ThemedText>
    </View>
  );
}

export default function TrainingDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const t = useTraining(id);
  const theme = useTheme();
  const ai = useAi();
  const { busy, error } = useAnalysis(id);
  const [note, setNote] = useState<string | null>(null);

  if (!t) {
    return (
      <ThemedView style={[styles.flex, styles.center]}>
        <ThemedText themeColor="textSecondary">Training nicht gefunden.</ThemedText>
      </ThemedView>
    );
  }

  const info = SPORT_INFO[t.sport];
  const start = new Date(t.startedAt);

  const logged = t.rpe != null;
  const isFit = t.source === 'fit';

  const stats: [string, string][] = [
    ['Dauer', formatDuration(t.durationS)],
    ...(t.rpe != null ? [['RPE', `${t.rpe} – ${RPE_LABEL[t.rpe]}`] as [string, string]] : []),
    ...(t.kcalTotal != null ? [['kcal laut Uhr', formatNumber(t.kcalTotal)] as [string, string]] : []),
    ...(t.kcalNet != null
      ? [
          ['Zählt fürs Tagesziel', logged ? `+${formatNumber(t.kcalNet)} kcal` : 'noch nicht geloggt'] as [
            string,
            string,
          ],
        ]
      : []),
    ...(t.avgHr != null ? [['Ø Herzfrequenz', `${t.avgHr} bpm`] as [string, string]] : []),
    ...(t.maxHr != null ? [['Max. Herzfrequenz', `${t.maxHr} bpm`] as [string, string]] : []),
    ...(t.trimp != null ? [['Trainingslast', `${t.trimp} TRIMP`] as [string, string]] : []),
    ...(t.distanceM ? [['Distanz', `${formatNumber(t.distanceM / 1000, 1)} km`] as [string, string]] : []),
    ...(t.ascentM ? [['Anstieg', `${formatNumber(t.ascentM)} hm`] as [string, string]] : []),
  ];

  return (
    <ThemedView style={styles.flex}>
      <Stack.Screen options={{ title: `${info.emoji} ${t.title || info.label}` }} />
      <ScreenTransition kind="push">
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <ThemedText type="footnote" themeColor="textSecondary" style={styles.when}>
            {start.toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
            {isFit ? ` · ${start.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })}` : ''}
            {t.device ? ` · ${t.device}` : ''}
          </ThemedText>

          <Section
            footer={
              logged
                ? `kcal: ${KCAL_SOURCE_LABEL[t.kcalSource ?? 'watch']}, ohne Ruheumsatz (≈ 1 kcal pro kg und Stunde) – der steckt schon im Tagesprofil.${
                    t.kcalSource === 'ai' && t.assessment?.kcalReason ? ` ${t.assessment.kcalReason}` : ''
                  }`
                : 'Dieses Training ist im Verlauf, zählt aber noch nicht zum kcal-Ziel.'
            }>
            <View style={styles.stats}>
              {stats.map(([l, v]) => (
                <Stat key={l} label={l} value={v} />
              ))}
            </View>
            {t.note && logged ? <ThemedText type="small">{t.note}</ThemedText> : null}
            <Button
              title={logged ? 'Bearbeiten' : `Für ${formatDayLabel(t.date)} loggen`}
              variant="secondary"
              onPress={() => router.push({ pathname: '/log-training', params: { id: t.id, date: t.date } })}
            />
          </Section>

          {isFit ? (
            <Section
              title={`Einschätzung von ${ai.name}`}
              footer={
                t.assessment
                  ? `Erstellt am ${new Date(t.assessment.createdAt).toLocaleDateString('de-DE')}. Vergleicht mit deinen früheren ${info.label}-Einheiten.`
                  : 'Die KI bewertet Belastung und HF-Verlauf, bestimmt die kcal genauer und vergleicht mit deinen früheren Einheiten.'
              }>
              {t.assessment ? (
                <View style={styles.assessment}>
                  <ThemedText type="headline">{t.assessment.headline}</ThemedText>
                  <ThemedText>{t.assessment.summary}</ThemedText>
                  {t.assessment.highlights.map((h, i) => (
                    <ThemedText key={i} type="small">
                      • {h}
                    </ThemedText>
                  ))}
                  <View style={[styles.tip, { backgroundColor: theme.accentSoft }]}>
                    <ThemedText type="small" style={{ color: theme.accentText }}>
                      Nächstes Mal: {t.assessment.nextTime}
                    </ThemedText>
                  </View>
                </View>
              ) : null}
              {ai.provider ? (
                <Button
                  title={
                    busy ? `${ai.name} schaut es sich an …` : t.assessment ? 'Neu einschätzen' : 'Training einschätzen'
                  }
                  variant={t.assessment ? 'secondary' : 'primary'}
                  onPress={() => void analyzeTraining(t.id)}
                  disabled={busy}
                  icon={
                    busy ? <ActivityIndicator color={t.assessment ? theme.accentText : theme.onAccent} /> : undefined
                  }
                />
              ) : (
                <Button title="KI einrichten" variant="secondary" onPress={() => router.push('/ai-settings')} />
              )}
              {error ? <Banner>{error}</Banner> : null}
            </Section>
          ) : null}

          {t.hrSeries && t.hrSeries.length > 1 ? (
            <Section title="Herzfrequenz" footer="Antippen oder darüberfahren zeigt den Wert.">
              <LineChart
                points={t.hrSeries}
                formatX={(s) => `${Math.round(s / 60)} min`}
                formatY={(y) => `${Math.round(y)} bpm`}
              />
            </Section>
          ) : null}

          {t.zones ? (
            <Section
              title="Zeit in Zonen"
              footer={`Zonen nach % der HFmax ${t.zoneMaxHr} bpm: Z1 50–60 %, Z2 60–70 %, Z3 70–80 %, Z4 80–90 %, Z5 ab 90 %.`}>
              <ZoneBars zones={t.zones} />
            </Section>
          ) : null}

          {logged ? null : (
            <>
              <Section title="Sportart" footer={t.sportRaw ? `In der Datei: ${t.sportRaw}` : undefined}>
                <View style={styles.chips}>
                  {SPORTS.map((s) => (
                    <Chip
                      key={s}
                      label={`${SPORT_INFO[s].emoji} ${SPORT_INFO[s].label}`}
                      selected={t.sport === s}
                      onPress={() => updateTraining(db, t.id, { sport: s })}
                    />
                  ))}
                </View>
              </Section>

              <Section title="Notiz" footer="Wird bei der Einschätzung berücksichtigt, z. B. „Projekt 7b, 3 Versuche“.">
                <TextField value={note ?? t.note ?? ''} onChangeText={setNote} placeholder="Wie lief es?" />
                {note != null && note !== (t.note ?? '') ? (
                  <Button
                    title="Notiz speichern"
                    compact
                    onPress={() => {
                      updateTraining(db, t.id, { note: note.trim() || null });
                      setNote(null);
                    }}
                  />
                ) : null}
              </Section>
            </>
          )}

          <Button
            title="Training löschen"
            variant="danger"
            onPress={() => {
              removeTraining(db, t.id);
              router.back();
            }}
          />
        </ScrollView>
      </ScreenTransition>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  center: { alignItems: 'center', justifyContent: 'center' },
  tabular: { fontVariant: ['tabular-nums'] },
  content: { padding: Spacing.three, gap: Spacing.four, width: '100%', maxWidth: MaxContentWidth, alignSelf: 'center' },
  when: { paddingHorizontal: Spacing.three, marginBottom: -Spacing.two },
  stats: { flexDirection: 'row', flexWrap: 'wrap', rowGap: Spacing.three },
  stat: { width: '50%', gap: 2 },
  assessment: { gap: Spacing.two },
  tip: { borderRadius: 12, padding: 12 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
});
