import { router } from 'expo-router';
import { ScrollView, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button, Chip, formatNumber, Section, Separator } from '@/components/ui/primitives';
import { Spacing } from '@/constants/theme';
import { clearDayTraining, resetDay, setDayTraining } from '@/data/day-plans';
import { db } from '@/db/client';
import { formatDayLabel, todayKey, type DateKey } from '@/domain/dates';
import { phaseForDate } from '@/domain/phases';
import {
  estimateDay,
  INTENSITY_LABEL,
  SLOT_LABEL,
  sessionsKcal,
  SPORT_INFO,
  type EstimatedSession,
  type TrainingTemplate,
} from '@/domain/training';
import { useDay, useTrainingRates } from '@/hooks/use-day';
import { useTemplates } from '@/hooks/use-training';

export function SessionRow({ s }: { s: EstimatedSession }) {
  return (
    <View
      style={styles.session}
      accessible
      accessibilityLabel={`${SLOT_LABEL[s.slot]}: ${SPORT_INFO[s.sport].label}, ${s.minutes} Minuten, ${INTENSITY_LABEL[s.intensity]}, plus ${s.kcal} kcal`}>
      <ThemedText style={styles.emoji}>{SPORT_INFO[s.sport].emoji}</ThemedText>
      <View style={styles.flex}>
        <ThemedText type="headline">{SPORT_INFO[s.sport].label}</ThemedText>
        <ThemedText type="footnote" themeColor="textSecondary">
          {SLOT_LABEL[s.slot]} · {s.minutes} min · {INTENSITY_LABEL[s.intensity]}
          {s.note ? ` · ${s.note}` : ''}
        </ThemedText>
      </View>
      <View style={styles.kcal}>
        <ThemedText type="headline" style={styles.tabular}>
          +{formatNumber(s.kcal)}
        </ThemedText>
        <ThemedText type="footnote" themeColor="textSecondary">
          {s.basis === 'history' ? 'deine Werte' : 'Schätzung'}
        </ThemedText>
      </View>
    </View>
  );
}

/** Training eines Tages: laut Phase oder abweichend (Vorlage, Text, trainingsfrei). */
export function DayTrainingCard({ date }: { date: DateKey }) {
  const { training, bodyWeightKg: weight, phases } = useDay(date);
  const templates = useTemplates();
  const rates = useTrainingRates();
  const total = sessionsKcal(training?.sessions);
  const inPhase = !!phaseForDate(phases, date);
  const changed = !!training && training.source !== 'plan';

  const apply = (t: TrainingTemplate) => {
    const est = estimateDay(t.sessions, weight, rates);
    setDayTraining(db, date, { label: t.name, templateId: t.id, source: 'template', sessions: est.sessions });
  };

  const day = formatDayLabel(date, todayKey());
  return (
    <Section
      title={`Trainingstag · ${day}`}
      footer={
        training
          ? `Basis ist dein Standardprofil (Ruhetag); der Mehrverbrauch kommt dazu. ${
              training.sessions.some((s) => s.basis === 'met')
                ? `Schätzung nach MET-Werten${weight ? '' : ' mit 75 kg (kein Gewicht hinterlegt)'}; mit hochgeladenen Trainings werden es deine eigenen Werte.`
                : ''
            }`
          : 'Wähle eine Vorlage oder beschreibe deinen Tag – das kcal-Ziel passt sich an.'
      }>
      {training ? (
        <>
          <View style={styles.headRow}>
            <ThemedText type="headline" style={styles.flex} numberOfLines={2}>
              {training.label}
            </ThemedText>
            <ThemedText type="headline" style={[styles.tabular, styles.total]}>
              +{formatNumber(total)} kcal
            </ThemedText>
          </View>
          {training.rationale ? (
            <ThemedText type="footnote" themeColor="textSecondary">
              {training.rationale}
            </ThemedText>
          ) : null}
          {training.sessions.map((s, i) => (
            <View key={i}>
              <Separator />
              <SessionRow s={s} />
            </View>
          ))}
          <Separator />
        </>
      ) : null}

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
        {templates.map((t) => (
          <Chip
            key={t.id}
            label={`${t.emoji} ${t.name}`}
            selected={training?.templateId === t.id}
            onPress={() => apply(t)}
          />
        ))}
      </ScrollView>
      <View style={styles.buttons}>
        <View style={styles.flex}>
          <Button
            title="Tag beschreiben"
            compact
            onPress={() => router.push({ pathname: '/describe-day', params: { date } })}
          />
        </View>
        {training?.sessions.length ? (
          <Button title="Trainingsfrei" variant="secondary" compact onPress={() => clearDayTraining(db, date)} />
        ) : null}
      </View>
      {changed ? (
        <Button
          title={inPhase ? 'Zurück zum Phasenplan' : 'Zurück zum Wochenplan'}
          variant="ghost"
          compact
          onPress={() => resetDay(db, date)}
        />
      ) : null}
    </Section>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  tabular: { fontVariant: ['tabular-nums'] },
  headRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  total: { flexShrink: 0 },
  session: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 6 },
  emoji: { fontSize: 24, lineHeight: 30, width: 32, textAlign: 'center' },
  kcal: { alignItems: 'flex-end' },
  chips: { gap: Spacing.two, paddingVertical: 2 },
  buttons: { flexDirection: 'row', gap: Spacing.two, alignItems: 'center' },
});
