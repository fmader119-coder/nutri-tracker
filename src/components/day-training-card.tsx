import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { useAnalysis } from '@/ai/analysis';
import { ThemedText } from '@/components/themed-text';
import { Button, Chip, formatNumber, Section, Separator } from '@/components/ui/primitives';
import { Spacing } from '@/constants/theme';
import { clearDayTraining, resetDay, setDayTraining } from '@/data/day-plans';
import { db } from '@/db/client';
import type { TrainingRow } from '@/db/schema';
import { formatDayLabel, todayKey, type DateKey } from '@/domain/dates';
import { phaseForDate } from '@/domain/phases';
import {
  estimateDay,
  formatDuration,
  INTENSITY_LABEL,
  SLOT_LABEL,
  SPORT_INFO,
  type EstimatedSession,
  type TrainingTemplate,
} from '@/domain/training';
import { useDay, useTrainingRates } from '@/hooks/use-day';
import { useTemplates } from '@/hooks/use-training';
import { useTheme } from '@/hooks/use-theme';

/** Woher die kcal eines geloggten Trainings stammen. */
export const KCAL_SOURCE_LABEL = { watch: 'laut Uhr', rpe: 'aus Dauer + RPE', ai: 'KI-Auswertung' } as const;

function PlannedRow({ s, onLog }: { s: EstimatedSession; onLog?: () => void }) {
  return (
    <View style={styles.session}>
      <ThemedText style={styles.emoji}>{SPORT_INFO[s.sport].emoji}</ThemedText>
      <View style={styles.flex}>
        <ThemedText type="headline">{SPORT_INFO[s.sport].label}</ThemedText>
        <ThemedText type="footnote" themeColor="textSecondary">
          {SLOT_LABEL[s.slot]} · {s.minutes} min · {INTENSITY_LABEL[s.intensity]}
        </ThemedText>
        <ThemedText type="footnote" themeColor="textSecondary" style={styles.tabular}>
          geplant, ca. +{formatNumber(s.kcal)} kcal
        </ThemedText>
      </View>
      {onLog ? <Button title="Loggen" compact onPress={onLog} /> : null}
    </View>
  );
}

function LoggedRow({ t }: { t: TrainingRow }) {
  const theme = useTheme();
  const { busy, error } = useAnalysis(t.id);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${SPORT_INFO[t.sport].label}, geloggt, plus ${t.kcalNet ?? 0} kcal. Details`}
      onPress={() => router.push({ pathname: '/training/[id]', params: { id: t.id } })}
      style={({ pressed }) => [styles.session, { opacity: pressed ? 0.6 : 1 }]}>
      <ThemedText style={styles.emoji}>{SPORT_INFO[t.sport].emoji}</ThemedText>
      <View style={styles.flex}>
        <ThemedText type="headline">
          {SPORT_INFO[t.sport].label} <ThemedText style={{ color: theme.accentText }}>✓</ThemedText>
        </ThemedText>
        <ThemedText type="footnote" themeColor="textSecondary">
          {formatDuration(t.durationS)} · RPE {t.rpe}
        </ThemedText>
      </View>
      <View style={styles.kcal}>
        <ThemedText type="headline" style={styles.tabular}>
          +{formatNumber(t.kcalNet ?? 0)} kcal
        </ThemedText>
        <ThemedText type="footnote" themeColor="textSecondary">
          {busy ? 'KI wertet aus …' : error ? 'KI fehlgeschlagen' : KCAL_SOURCE_LABEL[t.kcalSource ?? 'watch']}
        </ThemedText>
      </View>
    </Pressable>
  );
}

/** Training eines Tages: was theoretisch ansteht, was geloggt ist, und Plan für den Tag ändern. */
export function DayTrainingCard({ date }: { date: DateKey }) {
  const { training, sessions, bodyWeightKg: weight, phases } = useDay(date);
  const templates = useTemplates();
  const rates = useTrainingRates();
  const [editing, setEditing] = useState(false);
  const planned = training?.sessions ?? [];
  const future = date > todayKey();
  const inPhase = !!phaseForDate(phases, date);
  const changed = !!training && training.source !== 'plan';

  const log = (planIndex?: number) =>
    router.push({
      pathname: '/log-training',
      params: planIndex == null ? { date } : { date, planIndex: String(planIndex) },
    });

  const apply = (t: TrainingTemplate) => {
    const est = estimateDay(t.sessions, weight, rates);
    setDayTraining(db, date, { label: t.name, templateId: t.id, source: 'template', sessions: est.sessions });
    setEditing(false);
  };

  return (
    <Section
      title={`Training · ${formatDayLabel(date)}`}
      footer={
        future
          ? 'Loggen kannst du ab dem Trainingstag.'
          : 'Geplante Einheiten zählen erst zum kcal-Ziel, wenn du sie mit Dauer und RPE geloggt hast.'
      }>
      {planned.length === 0 ? (
        <ThemedText themeColor="textSecondary">
          {training ? 'Kein Training geplant – Ruhetag.' : 'Kein Training geplant.'}
        </ThemedText>
      ) : null}
      {planned.map((s, i) => {
        const done = sessions.done[i];
        return (
          <View key={i}>
            {i > 0 ? <Separator /> : null}
            {done ? <LoggedRow t={done} /> : <PlannedRow s={s} onLog={future ? undefined : () => log(i)} />}
          </View>
        );
      })}
      {sessions.extra.map((t) => (
        <View key={t.id}>
          <Separator />
          <LoggedRow t={t} />
        </View>
      ))}

      <View style={styles.buttons}>
        {future ? null : <Button title="Anderes loggen" variant="secondary" compact onPress={() => log()} />}
        <Button
          title={editing ? 'Fertig' : 'Plan ändern'}
          variant="ghost"
          compact
          onPress={() => setEditing(!editing)}
        />
      </View>
      {editing ? (
        <>
          <ThemedText type="footnote" themeColor="textSecondary">
            Plan nur für diesen Tag:
          </ThemedText>
          <View style={styles.chips}>
            {templates.map((t) => (
              <Chip
                key={t.id}
                label={`${t.emoji} ${t.name}`}
                selected={training?.templateId === t.id}
                onPress={() => apply(t)}
              />
            ))}
            <Chip
              label="Trainingsfrei"
              selected={!!training && planned.length === 0}
              onPress={() => {
                clearDayTraining(db, date);
                setEditing(false);
              }}
            />
          </View>
          {changed ? (
            <Button
              title={inPhase ? 'Zurück zum Phasenplan' : 'Zurück zum Wochenplan'}
              variant="ghost"
              compact
              onPress={() => {
                resetDay(db, date);
                setEditing(false);
              }}
            />
          ) : null}
        </>
      ) : null}
    </Section>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  tabular: { fontVariant: ['tabular-nums'] },
  session: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 6 },
  emoji: { fontSize: 24, lineHeight: 30, width: 32, textAlign: 'center' },
  kcal: { alignItems: 'flex-end' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two, alignItems: 'center' },
});
