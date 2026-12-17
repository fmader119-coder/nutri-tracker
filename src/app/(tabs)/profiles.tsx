import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Banner, Button, Card, Chip, formatNumber, NumberField, parseNumber } from '@/components/ui/primitives';
import { MaxContentWidth, Spacing } from '@/constants/theme';
import { setSetting } from '@/data/settings';
import { setWeight } from '@/data/weights';
import { db } from '@/db/client';
import { ISO_WEEKDAYS, todayKey, WEEKDAY_SHORT_DE } from '@/domain/dates';
import { describeWarning, resolveGoalSpec } from '@/domain/goals';
import { useBodyWeight, useProfiles } from '@/hooks/use-day';
import { useTheme } from '@/hooks/use-theme';

export default function ProfilesScreen() {
  const { active, settings } = useProfiles();
  const weight = useBodyWeight(todayKey());
  const theme = useTheme();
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
      <SafeAreaView style={styles.flex} edges={['top']}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <ThemedText type="subtitle" style={styles.title}>
            Tagesprofile
          </ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            Lege Profile für unterschiedliche Trainingstage an und ordne sie im Wochenplan zu. Im Tagebuch kannst du
            für jeden Tag mit einem Tipp ein anderes Profil wählen.
          </ThemedText>

          {/* Profile */}
          {active.map((p) => {
            const t = resolveGoalSpec(p.spec, { bodyWeightKg: weight });
            return (
              <Pressable
                key={p.id}
                accessibilityRole="button"
                onPress={() => router.push({ pathname: '/profile/[id]', params: { id: p.id } })}
                style={({ pressed }) => ({ opacity: pressed ? 0.75 : 1 })}>
                <Card style={styles.profileCard}>
                  <ThemedText style={styles.emoji}>{p.emoji}</ThemedText>
                  <View style={styles.flex}>
                    <ThemedText type="smallBold">
                      {p.name}
                      {settings.defaultProfileId === p.id ? '  · Standard' : ''}
                    </ThemedText>
                    <ThemedText type="small" themeColor="textSecondary">
                      {formatNumber(t.energyKcal)} kcal · P {t.protein} g · K {t.carbs} g · F {t.fat} g
                    </ThemedText>
                    {t.warnings.slice(0, 1).map((w, i) => (
                      <ThemedText key={i} type="small" style={{ color: theme.warning }}>
                        {describeWarning(w)}
                      </ThemedText>
                    ))}
                  </View>
                  <ThemedText themeColor="textSecondary">›</ThemedText>
                </Card>
              </Pressable>
            );
          })}
          <Button
            variant="secondary"
            title="+ Neues Profil"
            onPress={() => router.push({ pathname: '/profile/[id]', params: { id: 'new' } })}
          />

          {/* Wochenplan */}
          <Card>
            <ThemedText type="smallBold">Wochenplan</ThemedText>
            <ThemedText type="small" themeColor="textSecondary">
              {active.map((p) => `${p.emoji} ${p.name}`).join('   ')}
            </ThemedText>
            {ISO_WEEKDAYS.map((wd) => (
              <View key={wd} style={styles.weekRow}>
                <ThemedText type="smallBold" style={styles.weekday}>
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
            ))}
          </Card>

          {/* Körpergewicht */}
          <Card>
            <ThemedText type="smallBold">Körpergewicht</ThemedText>
            <ThemedText type="small" themeColor="textSecondary">
              {weight ? `Aktuell: ${formatNumber(weight, 1)} kg.` : 'Noch kein Gewicht hinterlegt.'} Wird für Ziele in
              g/kg (z. B. Protein) verwendet.
            </ThemedText>
            <View style={styles.weightRow}>
              <View style={styles.flex}>
                <NumberField value={weightText} onChangeText={setWeightText} unit="kg" placeholder="z. B. 80" />
              </View>
              <Button title="Speichern" onPress={saveWeight} />
            </View>
            {weightError ? <Banner>{weightError}</Banner> : null}
          </Card>
        </ScrollView>
      </SafeAreaView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: {
    padding: Spacing.three,
    paddingBottom: 140,
    gap: Spacing.three,
    width: '100%',
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
  },
  title: { fontSize: 28, lineHeight: 34 },
  profileCard: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  emoji: { fontSize: 26, lineHeight: 32 },
  weekRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, paddingVertical: 2 },
  weekday: { width: 28 },
  chips: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  weightRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
});
