import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { ScreenTransition } from '@/components/ui/screen-transition';
import { Banner, Button, NumberField, parseNumber, Segmented, TextField } from '@/components/ui/primitives';
import { Spacing } from '@/constants/theme';
import { addQuickEntry } from '@/data/diary';
import { db } from '@/db/client';
import { todayKey } from '@/domain/dates';
import { MEALS, type Meal } from '@/domain/diary';
import { energyFromMacros } from '@/domain/nutrients';

const MEAL_SHORT: Record<Meal, string> = { breakfast: 'Frühstück', lunch: 'Mittag', dinner: 'Abend', snack: 'Snack' };
const MEAL_OPTIONS = MEALS.map((m) => ({ value: m, label: MEAL_SHORT[m] }));

export default function AddEntryScreen() {
  const params = useLocalSearchParams<{ date: string; meal: Meal }>();
  const [meal, setMeal] = useState<Meal>(params.meal ?? 'snack');
  const [name, setName] = useState('');
  const [kcal, setKcal] = useState('');
  const [protein, setProtein] = useState('');
  const [carbs, setCarbs] = useState('');
  const [fat, setFat] = useState('');
  const [error, setError] = useState<string | null>(null);

  const macros = { protein: parseNumber(protein), carbs: parseNumber(carbs), fat: parseNumber(fat) };
  const kcalFromMacros = Math.round(energyFromMacros(macros));
  const hasMacros = Object.values(macros).some((v) => v !== undefined);

  const save = () => {
    try {
      addQuickEntry(db, {
        date: params.date ?? todayKey(),
        meal,
        name,
        energyKcal: parseNumber(kcal),
        ...macros,
      });
      router.back();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <ThemedView style={styles.flex}>
      <ScreenTransition kind="modal">
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <Banner tone="info">
            Lebensmittelsuche und Barcode-Scanner folgen im nächsten Schritt – hier der Schnelleintrag.
          </Banner>

          <Segmented options={MEAL_OPTIONS} value={meal} onChange={setMeal} />
          <TextField
            label="Bezeichnung (optional)"
            value={name}
            onChangeText={setName}
            placeholder="z. B. Proteinshake"
          />
          <NumberField
            label="Kalorien"
            value={kcal}
            onChangeText={setKcal}
            unit="kcal"
            placeholder={hasMacros ? `${kcalFromMacros} (aus Makros)` : '0'}
          />
          <View style={styles.row}>
            <View style={styles.flex}>
              <NumberField label="Protein" value={protein} onChangeText={setProtein} unit="g" placeholder="0" />
            </View>
            <View style={styles.flex}>
              <NumberField label="Kohlenhydr." value={carbs} onChangeText={setCarbs} unit="g" placeholder="0" />
            </View>
            <View style={styles.flex}>
              <NumberField label="Fett" value={fat} onChangeText={setFat} unit="g" placeholder="0" />
            </View>
          </View>

          {error ? <Banner>{error}</Banner> : null}
          <Button title="Hinzufügen" onPress={save} />
          <ThemedText type="small" themeColor="textSecondary">
            Ohne Kalorienangabe werden die kcal aus den Makros berechnet (4/4/9 kcal pro g).
          </ThemedText>
        </ScrollView>
      </ScreenTransition>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: { padding: Spacing.three, gap: Spacing.three, paddingBottom: Spacing.six },
  row: { flexDirection: 'row', gap: Spacing.two },
});
