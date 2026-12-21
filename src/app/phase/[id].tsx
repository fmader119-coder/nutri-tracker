import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { MonthCalendar, PHASE_THEME } from '@/components/month-calendar';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { NavButton } from '@/components/ui/nav-button';
import {
  Banner,
  Button,
  Chip,
  formatNumber,
  Section,
  Segmented,
  Separator,
  TextField,
} from '@/components/ui/primitives';
import { ScreenTransition } from '@/components/ui/screen-transition';
import { MaxContentWidth, Spacing } from '@/constants/theme';
import { deletePhase, savePhase } from '@/data/phases';
import { db } from '@/db/client';
import {
  addDays,
  daysBetween,
  formatDayLabel,
  isDateKey,
  ISO_WEEKDAYS,
  todayKey,
  WEEKDAY_SHORT_DE,
  type IsoWeekday,
} from '@/domain/dates';
import { resolveGoalSpec } from '@/domain/goals';
import { PHASE_COLORS, PHASE_NAMES, validatePhase, weekSummary, type TrainingPhase } from '@/domain/phases';
import {
  estimateDay,
  INTENSITIES,
  INTENSITY_LABEL,
  SLOT_LABEL,
  SLOTS,
  SPORT_INFO,
  SPORTS,
  type PlannedSession,
} from '@/domain/training';
import { useBodyWeight, usePhases, useProfiles, useTrainingRates } from '@/hooks/use-day';
import { useTemplates } from '@/hooks/use-training';
import { useTheme } from '@/hooks/use-theme';

const WEEKS = [2, 4, 6, 8, 12];
const FIRST_SESSION: PlannedSession = { sport: 'climbing', slot: 'evening', minutes: 90, intensity: 'moderate' };
const COLOR_LABEL = { blue: 'Blau', amber: 'Gelb', violet: 'Violett', green: 'Grün' } as const;

type Draft = Omit<TrainingPhase, 'id'>;

export default function PhaseScreen() {
  const { id, date } = useLocalSearchParams<{ id: string; date?: string }>();
  const phases = usePhases();
  const existing = phases.find((p) => p.id === id);
  if (id !== 'new' && !existing) {
    return (
      <ThemedView style={[styles.flex, styles.content]}>
        <ThemedText themeColor="textSecondary">Diese Phase gibt es nicht mehr.</ThemedText>
      </ThemedView>
    );
  }
  const start = date && isDateKey(date) ? date : todayKey();
  const initial: Draft = existing ?? {
    name: '',
    // nächste Farbe, die gerade nicht verwendet wird
    color: PHASE_COLORS.find((c) => !phases.some((p) => p.color === c)) ?? PHASE_COLORS[phases.length % 4],
    startDate: start,
    endDate: addDays(start, 6 * 7 - 1),
    plan: {},
  };
  return <PhaseEditor key={id} id={existing?.id} initial={initial} phases={phases} />;
}

function PhaseEditor({ id, initial, phases }: { id?: string; initial: Draft; phases: TrainingPhase[] }) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { all, settings } = useProfiles();
  const weight = useBodyWeight(todayKey());
  const rates = useTrainingRates();
  const [draft, setDraft] = useState(initial);
  const [picking, setPicking] = useState<'startDate' | 'endDate' | null>(null);
  const [openDay, setOpenDay] = useState<IsoWeekday | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const patch = (p: Partial<Draft>) => {
    setDraft((d) => ({ ...d, ...p }));
    setError(null);
  };
  const setDay = (day: IsoWeekday, sessions: PlannedSession[]) => patch({ plan: { ...draft.plan, [day]: sessions } });

  const base = all.find((p) => p.id === settings.defaultProfileId);
  const baseKcal = base ? resolveGoalSpec(base.spec, { bodyWeightKg: weight }).energyKcal : null;
  const sum = weekSummary(draft.plan, weight, rates);
  const length = daysBetween(draft.startDate, draft.endDate) + 1;

  const save = () => {
    const problem = validatePhase({ ...draft, id }, phases);
    if (problem) return setError(problem);
    savePhase(db, { ...draft, id });
    router.back();
  };

  const remove = () => {
    if (!confirmDelete) return setConfirmDelete(true);
    if (id) deletePhase(db, id);
    router.back();
  };

  return (
    <ThemedView style={styles.flex}>
      <Stack.Screen options={{ title: id ? 'Phase bearbeiten' : 'Neue Phase' }} />
      <ScreenTransition kind="push">
        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + Spacing.five }]}>
          <Section title="Name">
            <TextField value={draft.name} onChangeText={(name) => patch({ name })} placeholder="z. B. Aufbau" />
            <View style={styles.chips}>
              {PHASE_NAMES.map((n) => (
                <Chip key={n} label={n} selected={draft.name === n} onPress={() => patch({ name: n })} />
              ))}
            </View>
            <View style={styles.colors}>
              {PHASE_COLORS.map((c) => (
                <Pressable
                  key={c}
                  accessibilityRole="button"
                  accessibilityLabel={`Farbe ${COLOR_LABEL[c]}`}
                  accessibilityState={{ selected: draft.color === c }}
                  onPress={() => patch({ color: c })}
                  style={[styles.color, { borderColor: draft.color === c ? theme.text : 'transparent' }]}>
                  <View style={[styles.colorFill, { backgroundColor: theme[PHASE_THEME[c]] }]} />
                </Pressable>
              ))}
            </View>
          </Section>

          <Section title="Zeitraum">
            <View style={styles.dates}>
              {(['startDate', 'endDate'] as const).map((key) => (
                <Pressable
                  key={key}
                  accessibilityRole="button"
                  accessibilityState={{ expanded: picking === key }}
                  onPress={() => setPicking(picking === key ? null : key)}
                  style={[
                    styles.dateButton,
                    { backgroundColor: theme.fill, borderColor: picking === key ? theme.accent : 'transparent' },
                  ]}>
                  <ThemedText type="footnote" themeColor="textSecondary">
                    {key === 'startDate' ? 'Beginn' : 'Letzter Tag'}
                  </ThemedText>
                  <ThemedText type="headline">{formatDayLabel(draft[key])}</ThemedText>
                </Pressable>
              ))}
            </View>
            {picking ? (
              <MonthCalendar
                key={picking}
                value={draft[picking]}
                phases={[...phases.filter((p) => p.id !== id), { ...draft, id: 'draft' }]}
                onChange={(d) => {
                  // Beginn verschieben verschiebt die ganze Phase, die Länge bleibt
                  patch(
                    picking === 'startDate'
                      ? { startDate: d, endDate: addDays(d, Math.max(1, length) - 1) }
                      : { endDate: d },
                  );
                  setPicking(null);
                }}
              />
            ) : null}
            <View style={styles.chips}>
              {WEEKS.map((w) => (
                <Chip
                  key={w}
                  label={`${w} Wochen`}
                  selected={length === w * 7}
                  onPress={() => patch({ endDate: addDays(draft.startDate, w * 7 - 1) })}
                />
              ))}
            </View>
          </Section>

          <Section
            title="Trainingsplan pro Woche"
            style={styles.list}
            footer={
              sum.count
                ? `${sum.count} ${sum.count === 1 ? 'Einheit' : 'Einheiten'} · ${formatNumber(sum.minutes / 60, 1)} h pro Woche · im Schnitt +${formatNumber(sum.kcalPerDay)} kcal pro Tag. Der Plan wiederholt sich jede Woche. Die kcal sind eine Vorschau und zählen erst, wenn du die Einheit geloggt hast.`
                : 'Tippe auf einen Tag und trage deine Einheiten ein. Tage ohne Einheit sind Ruhetage.'
            }>
            {ISO_WEEKDAYS.map((wd, i) => {
              const sessions = draft.plan[wd] ?? [];
              const kcal = estimateDay(sessions, weight, rates).totalKcal;
              const open = openDay === wd;
              return (
                <View key={wd}>
                  {i > 0 ? <Separator inset={Spacing.three} /> : null}
                  <Pressable
                    accessibilityRole="button"
                    accessibilityState={{ expanded: open }}
                    onPress={() => setOpenDay(open ? null : wd)}
                    style={({ pressed }) => [styles.dayRow, { backgroundColor: pressed ? theme.fill : 'transparent' }]}>
                    <ThemedText type="headline" style={styles.weekday}>
                      {WEEKDAY_SHORT_DE[wd]}
                    </ThemedText>
                    <View style={styles.flex}>
                      {sessions.length ? (
                        sessions.map((s, k) => (
                          <ThemedText key={k} type="small" numberOfLines={1}>
                            {SPORT_INFO[s.sport].label} {s.minutes} min, {INTENSITY_LABEL[s.intensity]}
                          </ThemedText>
                        ))
                      ) : (
                        <ThemedText type="small" themeColor="textSecondary">
                          Ruhetag
                        </ThemedText>
                      )}
                    </View>
                    <ThemedText type="footnote" themeColor="textSecondary" style={styles.tabular}>
                      {baseKcal !== null ? `${formatNumber(baseKcal + kcal)} kcal` : `+${formatNumber(kcal)} kcal`}
                    </ThemedText>
                    <ThemedText style={[styles.chevron, { color: theme.textSecondary }]}>{open ? '−' : '+'}</ThemedText>
                  </Pressable>
                  {open ? <DayEditor sessions={sessions} onChange={(s) => setDay(wd, s)} /> : null}
                </View>
              );
            })}
          </Section>

          {error ? <Banner>{error}</Banner> : null}
          <Button title="Speichern" onPress={save} />
          {id ? (
            <Button title={confirmDelete ? 'Wirklich löschen?' : 'Phase löschen'} variant="danger" onPress={remove} />
          ) : null}
        </ScrollView>
      </ScreenTransition>
    </ThemedView>
  );
}

function DayEditor({ sessions, onChange }: { sessions: PlannedSession[]; onChange: (s: PlannedSession[]) => void }) {
  const theme = useTheme();
  const templates = useTemplates();
  const update = (i: number, p: Partial<PlannedSession>) =>
    onChange(sessions.map((s, k) => (k === i ? { ...s, ...p } : s)));

  return (
    <View style={styles.editor}>
      {sessions.map((s, i) => (
        <View key={i} style={[styles.session, { backgroundColor: theme.fill }]}>
          <View style={styles.chips}>
            {SPORTS.map((sport) => (
              <Chip
                key={sport}
                label={`${SPORT_INFO[sport].emoji} ${SPORT_INFO[sport].label}`}
                selected={s.sport === sport}
                onPress={() => update(i, { sport })}
              />
            ))}
          </View>
          <View style={styles.minutes}>
            <ThemedText type="small" style={styles.flex}>
              Dauer
            </ThemedText>
            <NavButton
              label="−"
              a11y="15 Minuten kürzer"
              onPress={() => update(i, { minutes: Math.max(15, s.minutes - 15) })}
            />
            <ThemedText type="headline" style={styles.minutesValue}>
              {s.minutes} min
            </ThemedText>
            <NavButton
              label="+"
              a11y="15 Minuten länger"
              onPress={() => update(i, { minutes: Math.min(480, s.minutes + 15) })}
            />
          </View>
          <Segmented
            options={INTENSITIES.map((v) => ({ value: v, label: INTENSITY_LABEL[v] }))}
            value={s.intensity}
            onChange={(intensity) => update(i, { intensity })}
          />
          <View style={styles.chips}>
            {SLOTS.map((slot) => (
              <Chip
                key={slot}
                label={SLOT_LABEL[slot]}
                selected={s.slot === slot}
                onPress={() => update(i, { slot })}
              />
            ))}
          </View>
          <Button
            title="Einheit entfernen"
            variant="danger"
            compact
            onPress={() => onChange(sessions.filter((_, k) => k !== i))}
          />
        </View>
      ))}
      <Button
        title="Einheit hinzufügen"
        variant="secondary"
        compact
        onPress={() => onChange([...sessions, sessions.at(-1) ?? FIRST_SESSION])}
      />
      {sessions.length === 0 ? (
        <>
          <ThemedText type="footnote" themeColor="textSecondary">
            Oder eine Vorlage übernehmen:
          </ThemedText>
          <View style={styles.chips}>
            {templates.map((t) => (
              <Chip key={t.id} label={`${t.emoji} ${t.name}`} onPress={() => onChange(t.sessions)} />
            ))}
          </View>
        </>
      ) : null}
    </View>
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
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  colors: { flexDirection: 'row', gap: Spacing.two },
  color: { width: 44, height: 44, borderRadius: 22, borderWidth: 2, padding: 5 },
  colorFill: { flex: 1, borderRadius: 999 },
  dates: { flexDirection: 'row', gap: Spacing.two },
  dateButton: { flex: 1, borderRadius: 14, borderWidth: 2, paddingHorizontal: 12, paddingVertical: 8 },
  list: { paddingVertical: 6, paddingHorizontal: 0, gap: 0, overflow: 'hidden' },
  dayRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: Spacing.three,
    paddingVertical: 10,
    minHeight: 52,
  },
  weekday: { width: 28 },
  chevron: { fontSize: 22, lineHeight: 26, width: 16, textAlign: 'center' },
  editor: { paddingHorizontal: Spacing.three, paddingBottom: 14, gap: 12 },
  session: { borderRadius: 18, padding: 12, gap: 12 },
  minutes: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  minutesValue: { minWidth: 76, textAlign: 'center', fontVariant: ['tabular-nums'] },
});
