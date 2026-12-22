import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Switch, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { ScreenTransition } from '@/components/ui/screen-transition';
import { NavButton } from '@/components/ui/nav-button';
import { Banner, Button, Chip, formatNumber, Section, Separator } from '@/components/ui/primitives';
import { Colors, MaxContentWidth, Spacing, type ThemeName } from '@/constants/theme';
import { deleteDiary } from '@/data/reset';
import { setSetting } from '@/data/settings';
import { db } from '@/db/client';
import { ISO_WEEKDAYS, todayKey, WEEKDAY_SHORT_DE } from '@/domain/dates';
import { MEAL_LABEL_DE, percentSum, visibleMeals, withSecondSnack, type Meal, type MealPlan } from '@/domain/diary';
import { describeWarning, resolveGoalSpec } from '@/domain/goals';
import { useAi } from '@/ai';
import { useBodyWeight, useProfiles } from '@/hooks/use-day';
import { setDesign, useDesign, type Design } from '@/hooks/use-design';
import { useTheme } from '@/hooks/use-theme';

export default function SettingsScreen() {
  const { active, settings } = useProfiles();
  const weight = useBodyWeight(todayKey());
  const theme = useTheme();
  const ai = useAi();
  const base = active.find((p) => p.id === settings.defaultProfileId) ?? active[0];
  const standard = base ? resolveGoalSpec(base.spec, { bodyWeightKg: weight }).energyKcal : 0;
  return (
    <ThemedView style={styles.flex}>
      <ScreenTransition kind="push">
        <SafeAreaView style={styles.flex} edges={['bottom']}>
          <ScrollView contentContainerStyle={styles.content}>
            <DesignPicker />
            <MealPlanEditor saved={settings.mealPlan} energy={standard} />

            {/* Profile als gruppierte Liste */}
            <Section
              title="Tagesprofile"
              style={styles.list}
              footer="Ein Profil legt Kalorien und Makros für eine Art von Tag fest. Der Wochenplan legt fest, wann welches gilt.">
              {active.map((p, i) => {
                const t = resolveGoalSpec(p.spec, { bodyWeightKg: weight });
                const isDefault = settings.defaultProfileId === p.id;
                return (
                  <View key={p.id}>
                    {i > 0 ? <Separator inset={68} /> : null}
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`${p.name}${isDefault ? ', Standard' : ''}, ${formatNumber(t.energyKcal)} kcal. Bearbeiten`}
                      onPress={() => router.push({ pathname: '/profile/[id]', params: { id: p.id } })}
                      style={({ pressed }) => [styles.row, { backgroundColor: pressed ? theme.fill : 'transparent' }]}>
                      <View style={[styles.emojiBadge, { backgroundColor: theme.accentSoft }]}>
                        <ThemedText style={styles.emoji}>{p.emoji}</ThemedText>
                      </View>
                      <View style={styles.flex}>
                        <View style={styles.nameRow}>
                          <ThemedText type="headline" numberOfLines={1} style={styles.shrink}>
                            {p.name}
                          </ThemedText>
                          {isDefault ? (
                            <View style={[styles.badge, { backgroundColor: theme.fill }]}>
                              <ThemedText type="footnote" themeColor="textSecondary">
                                Standard
                              </ThemedText>
                            </View>
                          ) : null}
                        </View>
                        <ThemedText type="footnote" themeColor="textSecondary" style={styles.tabular}>
                          {formatNumber(t.energyKcal)} kcal · P {t.protein} · K {t.carbs} · F {t.fat} g
                        </ThemedText>
                        {t.warnings.slice(0, 1).map((w, k) => (
                          <ThemedText key={k} type="footnote" style={{ color: theme.warning }}>
                            {describeWarning(w)}
                          </ThemedText>
                        ))}
                      </View>
                      <ThemedText style={[styles.chevron, { color: theme.textSecondary }]}>›</ThemedText>
                    </Pressable>
                  </View>
                );
              })}
              <Separator inset={68} />
              <Pressable
                accessibilityRole="button"
                onPress={() => router.push({ pathname: '/profile/[id]', params: { id: 'new' } })}
                style={({ pressed }) => [styles.row, { backgroundColor: pressed ? theme.fill : 'transparent' }]}>
                <View style={[styles.emojiBadge, { backgroundColor: theme.fill }]}>
                  <ThemedText style={[styles.plus, { color: theme.accentText }]}>+</ThemedText>
                </View>
                <ThemedText type="headline" style={{ color: theme.accentText }}>
                  Neues Profil
                </ThemedText>
              </Pressable>
            </Section>

            {/* Wochenplan */}
            <Section
              title="Wochenplan"
              footer={active.map((p) => `${p.emoji} ${p.name}`).join('   ·   ')}
              style={styles.weekCard}>
              {ISO_WEEKDAYS.map((wd, i) => (
                <View key={wd}>
                  {i > 0 ? <Separator /> : null}
                  <View style={styles.weekRow}>
                    <ThemedText type="headline" style={styles.weekday}>
                      {WEEKDAY_SHORT_DE[wd]}
                    </ThemedText>
                    <View style={styles.chips}>
                      {active.map((p) => (
                        <Chip
                          key={p.id}
                          label={p.emoji}
                          accessibilityLabel={`${WEEKDAY_SHORT_DE[wd]}: ${p.name}`}
                          selected={settings.weekSchedule[wd] === p.id}
                          onPress={() => setSetting(db, 'weekSchedule', { ...settings.weekSchedule, [wd]: p.id })}
                        />
                      ))}
                    </View>
                  </View>
                </View>
              ))}
            </Section>

            {/* KI */}
            <Section title="KI" footer="Schätzt Essen auf Fotos, wertet Trainings aus und liest Nährwerttabellen ab. Gemini ist kostenlos.">
              <Pressable
                accessibilityRole="button"
                onPress={() => router.push('/ai-settings')}
                style={({ pressed }) => [styles.linkRow, { opacity: pressed ? 0.6 : 1 }]}>
                <ThemedText type="headline" style={styles.flex}>
                  API-Schlüssel & Herzfrequenz
                </ThemedText>
                <ThemedText type="footnote" themeColor="textSecondary">
                  {ai.provider ? ai.name : 'nicht eingerichtet'}
                </ThemedText>
                <ThemedText style={[styles.chevron, { color: theme.textSecondary }]}>›</ThemedText>
              </Pressable>
            </Section>

            <DeleteData />
          </ScrollView>
        </SafeAreaView>
      </ScreenTransition>
    </ThemedView>
  );
}

/** Zweistufig, weil es kein Zurück gibt */
function DeleteData() {
  const [step, setStep] = useState<'idle' | 'confirm' | 'done'>('idle');
  return (
    <Section
      title="Daten"
      footer="Löscht nur, was du bei den Mahlzeiten eingetragen hast. Gewicht, Trainings, Phasen, Produkte und Einstellungen bleiben.">
      {step === 'confirm' ? (
        <>
          <Banner>
            Alle Lebensmittel und Schnelleinträge an allen Tagen werden gelöscht. Das lässt sich nicht rückgängig
            machen.
          </Banner>
          <Button
            title="Endgültig löschen"
            variant="danger"
            onPress={() => {
              deleteDiary(db);
              setStep('done');
            }}
          />
          <Button title="Abbrechen" variant="secondary" onPress={() => setStep('idle')} />
        </>
      ) : (
        <>
          {step === 'done' ? <Banner tone="info">Alle Tagebucheinträge sind gelöscht.</Banner> : null}
          <Button title="Alle Tagebucheinträge löschen" variant="danger" onPress={() => setStep('confirm')} />
        </>
      )}
    </Section>
  );
}

const DESIGN_OPTIONS: { value: Design; label: string; hint: string; preview: ThemeName[] }[] = [
  { value: 'system', label: 'Auto', hint: 'wie das Handy', preview: ['light', 'dark'] },
  { value: 'light', label: 'Hell', hint: 'freundlich', preview: ['light'] },
  { value: 'dark', label: 'Schiefer', hint: 'gedämpft', preview: ['dark'] },
  { value: 'night', label: 'Nacht', hint: 'fast schwarz', preview: ['night'] },
];

function DesignPicker() {
  const theme = useTheme();
  const design = useDesign();
  return (
    <Section title="Design" style={styles.designs}>
      {DESIGN_OPTIONS.map((o) => {
        const selected = o.value === design;
        return (
          <Pressable
            key={o.value}
            accessibilityRole="radio"
            accessibilityState={{ checked: selected }}
            accessibilityLabel={`${o.label}, ${o.hint}`}
            onPress={() => setDesign(o.value)}
            style={({ pressed }) => [styles.design, { opacity: pressed ? 0.7 : 1 }]}>
            <View style={[styles.preview, { borderColor: selected ? theme.accent : theme.separator }]}>
              {o.preview.map((name) => (
                <DesignPreview key={name} name={name} />
              ))}
            </View>
            <ThemedText
              type="footnote"
              numberOfLines={1}
              style={selected ? { color: theme.accentText, fontWeight: 700 } : null}>
              {o.label}
            </ThemedText>
          </Pressable>
        );
      })}
    </Section>
  );
}

/** Miniatur der Startseite in den Farben des Designs */
function DesignPreview({ name }: { name: ThemeName }) {
  const c = Colors[name];
  return (
    <View style={[styles.mini, { backgroundColor: c.background }]}>
      <View style={[styles.miniHero, { backgroundColor: c.heroFrom }]}>
        <View style={[styles.miniRing, { borderColor: c.accent }]} />
      </View>
      {(['carbs', 'protein', 'fat'] as const).map((m) => (
        <View key={m} style={[styles.miniCard, { backgroundColor: c.backgroundElement }]}>
          <View style={[styles.miniBar, { backgroundColor: c[m] }]} />
        </View>
      ))}
    </View>
  );
}

const STEP = 5;

function MealPlanEditor({ saved, energy }: { saved: MealPlan; energy: number }) {
  // Zwischenstände (Summe ≠ 100 %) bleiben hier und werden erst gespeichert, wenn die Verteilung aufgeht
  const [draft, setDraft] = useState<MealPlan | null>(null);
  const plan = draft ?? saved;
  const sum = percentSum(plan);

  const change = (meal: Meal, by: number) => {
    const next = { ...plan, percent: { ...plan.percent, [meal]: Math.max(0, plan.percent[meal] + by) } };
    if (percentSum(next) === 100) {
      setSetting(db, 'mealPlan', next);
      setDraft(null);
    } else setDraft(next);
  };

  return (
    <Section
      title="Mahlzeiten"
      footer={`Anteil am Tagesziel${energy > 0 ? `, Beispiel mit ${formatNumber(energy)} kcal` : ''}. Gilt für alle Tage, auch vergangene.`}>
      {visibleMeals(plan).map((meal, i) => (
        <View key={meal} style={styles.mealBlock}>
          {i > 0 ? <Separator /> : null}
          <View style={styles.mealRow}>
            <View style={styles.flex}>
              <ThemedText type="headline">{MEAL_LABEL_DE[meal]}</ThemedText>
              {energy > 0 ? (
                <ThemedText type="footnote" themeColor="textSecondary" style={styles.tabular}>
                  {formatNumber((energy * plan.percent[meal]) / 100)} kcal
                </ThemedText>
              ) : null}
            </View>
            <NavButton
              label="−"
              a11y={`${MEAL_LABEL_DE[meal]} weniger`}
              disabled={plan.percent[meal] <= 0}
              onPress={() => change(meal, -STEP)}
            />
            <ThemedText type="headline" style={[styles.tabular, styles.percent]}>
              {plan.percent[meal]} %
            </ThemedText>
            <NavButton
              label="+"
              a11y={`${MEAL_LABEL_DE[meal]} mehr`}
              disabled={plan.percent[meal] >= 100}
              onPress={() => change(meal, STEP)}
            />
          </View>
        </View>
      ))}
      {sum !== 100 ? (
        <Banner>
          {`Summe ${sum} % – ${sum < 100 ? `noch ${100 - sum} % verteilen` : `${sum - 100} % zu viel`}. Gespeichert wird erst bei 100 %.`}
        </Banner>
      ) : null}
      <Separator />
      <View style={styles.mealRow}>
        <View style={styles.flex}>
          <ThemedText type="headline">Zweiter Snack</ThemedText>
          <ThemedText type="footnote" themeColor="textSecondary">
            Bekommt 10 % von der größten Mahlzeit
          </ThemedText>
        </View>
        <Switch
          accessibilityLabel="Zweiter Snack"
          value={saved.secondSnack}
          onValueChange={(on) => {
            setDraft(null);
            setSetting(db, 'mealPlan', withSecondSnack(saved, on));
          }}
        />
      </View>
    </Section>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  shrink: { flexShrink: 1 },
  content: {
    paddingHorizontal: Spacing.three,
    paddingTop: Spacing.two,
    paddingBottom: Spacing.five,
    gap: Spacing.four,
    width: '100%',
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
  },
  designs: { flexDirection: 'row', gap: 10 },
  design: { flex: 1, minWidth: 0, alignItems: 'center', gap: 6 },
  preview: {
    flexDirection: 'row',
    alignSelf: 'stretch',
    height: 96,
    borderRadius: 16,
    borderWidth: 2.5,
    overflow: 'hidden',
  },
  mini: { flex: 1, padding: 6, gap: 4 },
  miniHero: { flex: 1, borderRadius: 7, alignItems: 'center', justifyContent: 'center' },
  miniRing: { width: 20, height: 20, borderRadius: 10, borderWidth: 3 },
  miniCard: { height: 10, borderRadius: 4, justifyContent: 'center', paddingHorizontal: 4 },
  miniBar: { height: 3, borderRadius: 2, width: '70%' },
  mealBlock: { gap: Spacing.two },
  mealRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, minHeight: 46 },
  percent: { width: 54, textAlign: 'center' },
  list: { paddingVertical: 6, paddingHorizontal: 0, gap: 0, overflow: 'hidden' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: Spacing.three,
    paddingVertical: 10,
    minHeight: 60,
  },
  emojiBadge: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  emoji: { fontSize: 22, lineHeight: 28 },
  plus: { fontSize: 24, lineHeight: 26, fontWeight: 500 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  badge: { paddingHorizontal: 8, paddingVertical: 1, borderRadius: 999 },
  tabular: { fontVariant: ['tabular-nums'] },
  chevron: { fontSize: 24, lineHeight: 28, fontWeight: 500 },
  weekCard: { paddingVertical: 4, gap: 0 },
  weekRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, minHeight: 52 },
  weekday: { width: 36 },
  chips: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two, justifyContent: 'flex-end' },
  linkRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, minHeight: 44 },
});
