import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { ScreenTransition } from '@/components/ui/screen-transition';
import { Glow } from '@/components/ui/surface';
import {
  Banner,
  Button,
  Chip,
  formatNumber,
  NumberField,
  parseNumber,
  Section,
  Separator,
} from '@/components/ui/primitives';
import { MaxContentWidth, Spacing, TabBarClearance } from '@/constants/theme';
import { setSetting } from '@/data/settings';
import { setWeight } from '@/data/weights';
import { db } from '@/db/client';
import { ISO_WEEKDAYS, todayKey, WEEKDAY_SHORT_DE } from '@/domain/dates';
import { describeWarning, resolveGoalSpec } from '@/domain/goals';
import { useAi } from '@/ai';
import { useBodyWeight, useProfiles } from '@/hooks/use-day';
import { useTheme } from '@/hooks/use-theme';

export default function ProfilesScreen() {
  const { active, settings } = useProfiles();
  const weight = useBodyWeight(todayKey());
  const theme = useTheme();
  const ai = useAi();
  const [weightText, setWeightText] = useState('');
  const [weightError, setWeightError] = useState<string | null>(null);

  const saveWeight = () => {
    const kg = parseNumber(weightText);
    try {
      if (kg === undefined) throw new Error('Bitte ein Gewicht eingeben.');
      setWeight(db, todayKey(), kg);
      setWeightText('');
      setWeightError(null);
    } catch (e) {
      setWeightError((e as Error).message);
    }
  };

  return (
    <ThemedView style={styles.flex}>
      <Glow />
      <ScreenTransition kind="tab">
        <SafeAreaView style={styles.flex} edges={['top']}>
          <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
            <ThemedText type="largeTitle" accessibilityRole="header" style={styles.title}>
              Profile
            </ThemedText>

            {/* Profile als gruppierte Liste */}
            <Section
              title="Tagesprofile"
              style={styles.list}
              footer="Ein Profil legt Kalorien und Makros für eine Art von Tag fest. Im Tagebuch wählst du pro Tag mit einem Tipp ein anderes.">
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

            {/* Körpergewicht */}
            <Section
              title="Körpergewicht"
              footer={`${weight ? `Aktuell ${formatNumber(weight, 1)} kg.` : 'Noch kein Gewicht hinterlegt.'} Wird für Ziele in g/kg verwendet, z. B. beim Protein.`}>
              <View style={styles.weightRow}>
                <View style={styles.flex}>
                  <NumberField value={weightText} onChangeText={setWeightText} unit="kg" placeholder="z. B. 80" />
                </View>
                <Button title="Speichern" compact onPress={saveWeight} />
              </View>
              {weightError ? <Banner>{weightError}</Banner> : null}
              <Separator />
              <Pressable
                accessibilityRole="button"
                onPress={() => router.push('/weight-import')}
                style={({ pressed }) => [styles.linkRow, { opacity: pressed ? 0.6 : 1 }]}>
                <ThemedText type="headline" style={[styles.flex, { color: theme.accentText }]}>
                  Von Xiaomi-Waage importieren
                </ThemedText>
                <ThemedText style={[styles.chevron, { color: theme.textSecondary }]}>›</ThemedText>
              </Pressable>
            </Section>

            {/* KI */}
            <Section
              title="KI"
              footer="Wertet Tagesbeschreibungen aus, schätzt Trainings ein und liest Nährwerttabellen ab. Gemini ist kostenlos.">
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
          </ScrollView>
        </SafeAreaView>
      </ScreenTransition>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  shrink: { flexShrink: 1 },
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
  weightRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  linkRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, minHeight: 44 },
});
