import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { DayTrainingCard } from '@/components/day-training-card';
import { ScreenTransition } from '@/components/ui/screen-transition';
import { Glow } from '@/components/ui/surface';
import { Banner, Button, formatNumber, Section, Separator } from '@/components/ui/primitives';
import { MaxContentWidth, Spacing, TabBarClearance } from '@/constants/theme';
import { importFitFiles } from '@/data/fit-import';
import { db } from '@/db/client';
import { formatDayLabel, todayKey } from '@/domain/dates';
import { formatDuration, SPORT_INFO, SPORTS } from '@/domain/training';
import { useTrainings } from '@/hooks/use-training';
import { useTheme } from '@/hooks/use-theme';

export default function TrainingScreen() {
  const today = todayKey();
  const all = useTrainings();
  const theme = useTheme();
  const history = all.filter((t) => t.source === 'fit');
  const [showAll, setShowAll] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: 'info' | 'warning'; text: string } | null>(null);

  const upload = async () => {
    setBusy(true);
    setMessage(null);
    try {
      const res = await importFitFiles(db);
      if (!res) return;
      const parts = [
        res.added.length ? `${res.added.length} Training${res.added.length > 1 ? 's' : ''} gespeichert` : null,
        res.duplicates ? `${res.duplicates} schon vorhanden` : null,
        ...res.errors,
      ].filter(Boolean);
      setMessage({ tone: res.errors.length ? 'warning' : 'info', text: parts.join(' · ') });
      if (res.added.length === 1) router.push({ pathname: '/training/[id]', params: { id: res.added[0] } });
    } finally {
      setBusy(false);
    }
  };

  const counts = SPORTS.map((s) => ({ sport: s, items: all.filter((t) => t.sport === s) })).filter(
    (c) => c.items.length > 0,
  );

  return (
    <ThemedView style={styles.flex}>
      <Glow />
      <ScreenTransition kind="tab">
        <SafeAreaView style={styles.flex} edges={['top']}>
          <ScrollView contentContainerStyle={styles.content}>
            <ThemedText type="largeTitle" accessibilityRole="header" style={styles.title}>
              Training
            </ThemedText>

            <DayTrainingCard date={today} />

            {counts.length ? (
              <Section title="Fortschritt nach Sportart" style={styles.list}>
                {counts.map(({ sport, items }, i) => {
                  const hours = items.reduce((s, t) => s + t.durationS, 0) / 3600;
                  return (
                    <View key={sport}>
                      {i > 0 ? <Separator inset={68} /> : null}
                      <Pressable
                        accessibilityRole="button"
                        onPress={() => router.push({ pathname: '/sport/[sport]', params: { sport } })}
                        style={({ pressed }) => [
                          styles.row,
                          { backgroundColor: pressed ? theme.fill : 'transparent' },
                        ]}>
                        <View style={[styles.badge, { backgroundColor: theme.accentSoft }]}>
                          <ThemedText style={styles.emoji}>{SPORT_INFO[sport].emoji}</ThemedText>
                        </View>
                        <View style={styles.flex}>
                          <ThemedText type="headline">{SPORT_INFO[sport].label}</ThemedText>
                          <ThemedText type="footnote" themeColor="textSecondary" style={styles.tabular}>
                            {items.length} {items.length === 1 ? 'Einheit' : 'Einheiten'} · {formatNumber(hours, 1)} h ·
                            zuletzt {formatDayLabel(items[0].date, today)}
                          </ThemedText>
                        </View>
                        <ThemedText style={[styles.chevron, { color: theme.textSecondary }]}>›</ThemedText>
                      </Pressable>
                    </View>
                  );
                })}
              </Section>
            ) : null}

            {/* Verlauf: nur Trainings mit FIT-Datei */}
            <Section
              title={`Verlauf · ${history.length} FIT-${history.length === 1 ? 'Training' : 'Trainings'}`}
              style={styles.list}
              footer="Neue Dateien hängst du beim Loggen an. Suunto-App: Training öffnen → ··· → Exportieren → FIT. Hier importierte ältere Trainings zählen nicht zum kcal-Ziel, helfen aber beim Schätzen.">
              {history.length === 0 ? (
                <ThemedText themeColor="textSecondary" style={styles.empty}>
                  Noch keine Trainings mit FIT-Datei.
                </ThemedText>
              ) : null}
              {(showAll ? history : history.slice(0, 8)).map((t, i) => (
                <View key={t.id}>
                  {i > 0 ? <Separator inset={68} /> : null}
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => router.push({ pathname: '/training/[id]', params: { id: t.id } })}
                    style={({ pressed }) => [styles.row, { backgroundColor: pressed ? theme.fill : 'transparent' }]}>
                    <View style={[styles.badge, { backgroundColor: theme.fill }]}>
                      <ThemedText style={styles.emoji}>{SPORT_INFO[t.sport].emoji}</ThemedText>
                    </View>
                    <View style={styles.flex}>
                      <ThemedText type="headline" numberOfLines={1}>
                        {t.title || SPORT_INFO[t.sport].label}
                      </ThemedText>
                      <ThemedText type="footnote" themeColor="textSecondary" style={styles.tabular}>
                        {formatDayLabel(t.date, today)} · {formatDuration(t.durationS)}
                        {t.avgHr ? ` · Ø ${t.avgHr} bpm` : ''}
                        {t.rpe != null ? ` · RPE ${t.rpe}` : ''}
                        {t.kcalNet != null ? ` · ${formatNumber(t.kcalNet)} kcal` : ''}
                      </ThemedText>
                    </View>
                    <ThemedText style={[styles.chevron, { color: theme.textSecondary }]}>›</ThemedText>
                  </Pressable>
                </View>
              ))}
              <View style={styles.actions}>
                {history.length > 8 && !showAll ? (
                  <Button title="Alle anzeigen" variant="secondary" compact onPress={() => setShowAll(true)} />
                ) : null}
                <Button
                  title={busy ? 'Wird gelesen …' : 'Ältere FIT-Dateien importieren'}
                  variant="ghost"
                  compact
                  onPress={upload}
                  disabled={busy}
                />
                {message ? <Banner tone={message.tone}>{message.text}</Banner> : null}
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
  title: { paddingHorizontal: 4, marginBottom: -Spacing.two },
  list: { paddingVertical: 6, paddingHorizontal: 0, gap: 0, overflow: 'hidden' },
  empty: { padding: Spacing.three },
  actions: { paddingHorizontal: Spacing.three, paddingVertical: 8, gap: Spacing.two },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: Spacing.three,
    paddingVertical: 10,
    minHeight: 60,
  },
  badge: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  emoji: { fontSize: 22, lineHeight: 28 },
  chevron: { fontSize: 24, lineHeight: 28, fontWeight: 500 },
});
