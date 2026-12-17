import { router, useLocalSearchParams } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Button, Chip, formatNumber } from '@/components/ui/primitives';
import { Spacing } from '@/constants/theme';
import { resetDay, setDayEnergyDelta, setDayProfile } from '@/data/day-plans';
import { db } from '@/db/client';
import { formatDayLabel, todayKey } from '@/domain/dates';
import { resolveGoalSpec } from '@/domain/goals';
import { useDay } from '@/hooks/use-day';
import { useTheme } from '@/hooks/use-theme';

const DELTAS = [-300, -200, -100, 0, 100, 200, 300, 500];

export default function DayProfileSheet() {
  const { date = todayKey() } = useLocalSearchParams<{ date: string }>();
  const { day, dayPlan, profiles, bodyWeightKg } = useDay(date);
  const theme = useTheme();
  const hasOverride = !!(dayPlan?.profileId || dayPlan?.snapshot || dayPlan?.energyDeltaKcal);

  return (
    <ThemedView style={styles.flex}>
      <ScrollView contentContainerStyle={styles.content}>
        <ThemedText type="small" themeColor="textSecondary">
          Welches Profil gilt {formatDayLabel(date).startsWith('Heute') ? 'heute' : `am ${formatDayLabel(date)}`}?
        </ThemedText>

        {profiles.map((p) => {
          const t = resolveGoalSpec(p.spec, { bodyWeightKg });
          const selected = day.profileId === p.id;
          return (
            <Pressable
              key={p.id}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              onPress={() => {
                setDayProfile(db, date, p.id);
                router.back();
              }}
              style={({ pressed }) => [
                styles.row,
                {
                  backgroundColor: selected ? theme.accentSoft : theme.backgroundElement,
                  borderColor: selected ? theme.accent : 'transparent',
                  opacity: pressed ? 0.75 : 1,
                },
              ]}>
              <ThemedText style={styles.emoji}>{p.emoji}</ThemedText>
              <View style={styles.flex}>
                <ThemedText type="smallBold">{p.name}</ThemedText>
                <ThemedText type="small" themeColor="textSecondary">
                  {formatNumber(t.energyKcal)} kcal · P {t.protein} g · K {t.carbs} g · F {t.fat} g
                </ThemedText>
              </View>
              {selected ? <ThemedText style={{ color: theme.accent }}>✓</ThemedText> : null}
            </Pressable>
          );
        })}

        <View style={styles.section}>
          <ThemedText type="smallBold">Nur für diesen Tag anpassen</ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            Zusätzliche oder weniger Kalorien – die Differenz wird über das flexible Makro (meist Kohlenhydrate)
            ausgeglichen.
          </ThemedText>
          <View style={styles.chips}>
            {DELTAS.map((d) => (
              <Chip
                key={d}
                label={d === 0 ? '±0' : `${d > 0 ? '+' : '−'}${Math.abs(d)}`}
                selected={day.energyDeltaKcal === d}
                onPress={() => setDayEnergyDelta(db, date, d)}
              />
            ))}
          </View>
        </View>

        {hasOverride ? (
          <Button
            variant="ghost"
            title="Zurück zum Wochenplan"
            onPress={() => {
              resetDay(db, date);
              router.back();
            }}
          />
        ) : null}
      </ScrollView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: { padding: Spacing.three, gap: Spacing.two, paddingBottom: Spacing.six },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    padding: 12,
    borderRadius: 16,
    borderWidth: 1.5,
  },
  emoji: { fontSize: 24, lineHeight: 30 },
  section: { gap: Spacing.two, marginTop: Spacing.three },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
});
