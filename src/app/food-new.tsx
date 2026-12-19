import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { ScreenTransition } from '@/components/ui/screen-transition';
import { Banner, Button, NumberField, parseNumber, Section, Segmented, TextField } from '@/components/ui/primitives';
import { MaxContentWidth, Spacing } from '@/constants/theme';
import { ClaudeError, readNutritionLabel } from '@/ai/claude';
import { createUserFood } from '@/data/foods';
import { db } from '@/db/client';
import type { NutrientKey, NutrientMap } from '@/domain/nutrients';
import { useLocalValue } from '@/hooks/use-training';
import { pickLabelImage } from '@/lib/pick-image';
import { useTheme } from '@/hooks/use-theme';

const FIELDS: { key: NutrientKey; label: string; unit: string }[] = [
  { key: 'energyKcal', label: 'Kalorien', unit: 'kcal' },
  { key: 'protein', label: 'Protein', unit: 'g' },
  { key: 'carbs', label: 'Kohlenhydrate', unit: 'g' },
  { key: 'sugar', label: 'davon Zucker', unit: 'g' },
  { key: 'fat', label: 'Fett', unit: 'g' },
  { key: 'saturatedFat', label: 'davon gesättigt', unit: 'g' },
  { key: 'fiber', label: 'Ballaststoffe', unit: 'g' },
  { key: 'salt', label: 'Salz', unit: 'g' },
];

const fmt = (v: number | null | undefined) => (v == null ? '' : String(Math.round(v * 10) / 10).replace('.', ','));

/**
 * Produkt anlegen, wenn ein Barcode nicht in der Datenbank steht – einmal pro Produkt.
 * Am schnellsten: Nährwerttabelle fotografieren, Claude liest die Werte ab.
 */
export default function FoodNewScreen() {
  const params = useLocalSearchParams<{
    barcode?: string;
    name?: string;
    brand?: string;
    date?: string;
    meal?: string;
  }>();
  const theme = useTheme();
  const apiKey = useLocalValue('anthropicApiKey');
  const [name, setName] = useState(params.name ?? '');
  const [brand, setBrand] = useState(params.brand ?? '');
  const [baseUnit, setBaseUnit] = useState<'g' | 'ml'>('g');
  const [values, setValues] = useState<Partial<Record<NutrientKey, string>>>({});
  const [serving, setServing] = useState({ label: '', amount: '' });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: 'info' | 'warning'; text: string } | null>(null);

  const scanLabel = async () => {
    setMsg(null);
    try {
      const img = await pickLabelImage();
      if (!img) return;
      setBusy(true);
      const r = await readNutritionLabel(apiKey ?? '', img);
      if (r.name && !name) setName(r.name);
      if (r.brand && !brand) setBrand(r.brand);
      setBaseUnit(r.baseUnit);
      setValues(Object.fromEntries(Object.entries(r.per100).map(([k, v]) => [k, fmt(v)])));
      if (r.servingAmount) setServing({ label: r.servingLabel ?? '1 Portion', amount: fmt(r.servingAmount) });
      setMsg({ tone: 'info', text: 'Werte übernommen – bitte kurz mit der Packung vergleichen.' });
    } catch (e) {
      setMsg({ tone: 'warning', text: e instanceof ClaudeError ? e.message : (e as Error).message });
    } finally {
      setBusy(false);
    }
  };

  const save = () => {
    try {
      const per100: NutrientMap = {};
      for (const f of FIELDS) {
        const v = parseNumber(values[f.key] ?? '');
        if (v !== undefined) per100[f.key] = v;
      }
      const amount = parseNumber(serving.amount);
      const food = createUserFood(db, {
        name,
        brand,
        barcode: params.barcode,
        baseUnit,
        per100,
        servings: amount ? [{ id: 'serving', label: serving.label.trim() || '1 Portion', amount }] : [],
      });
      router.replace({ pathname: '/food/[id]', params: { id: food.id, date: params.date, meal: params.meal } });
    } catch (e) {
      setMsg({ tone: 'warning', text: (e as Error).message });
    }
  };

  return (
    <ThemedView style={styles.flex}>
      <ScreenTransition kind="modal">
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          {params.barcode ? (
            <Banner tone="info">
              Barcode {params.barcode} ist noch nicht in der Produktdatenbank. Einmal anlegen – beim nächsten Scan wird
              es sofort erkannt.
            </Banner>
          ) : null}

          <Section
            footer={
              apiKey
                ? 'Foto der Nährwerttabelle aufnehmen – Claude liest die Werte pro 100 g ab (ein paar Cent).'
                : 'Mit Claude (Profile → Claude) kannst du die Nährwerttabelle einfach fotografieren.'
            }>
            <Button
              title={busy ? 'Claude liest ab …' : 'Nährwerttabelle fotografieren'}
              onPress={scanLabel}
              disabled={busy || !apiKey}
              icon={busy ? <ActivityIndicator color={theme.onAccent} /> : undefined}
            />
          </Section>

          <Section title="Produkt">
            <TextField label="Name" value={name} onChangeText={setName} placeholder="z. B. Skyr Natur" />
            <TextField label="Marke (optional)" value={brand} onChangeText={setBrand} />
            <Segmented
              options={[
                { value: 'g', label: 'fest (g)' },
                { value: 'ml', label: 'flüssig (ml)' },
              ]}
              value={baseUnit}
              onChange={setBaseUnit}
            />
          </Section>

          <Section title={`Nährwerte pro 100 ${baseUnit}`}>
            <View style={styles.grid}>
              {FIELDS.map((f) => (
                <View key={f.key} style={styles.cell}>
                  <NumberField
                    label={f.label}
                    value={values[f.key] ?? ''}
                    onChangeText={(t) => setValues((v) => ({ ...v, [f.key]: t }))}
                    unit={f.unit}
                  />
                </View>
              ))}
            </View>
          </Section>

          <Section title="Portion (optional)">
            <View style={styles.grid}>
              <View style={styles.cell}>
                <TextField
                  label="Bezeichnung"
                  value={serving.label}
                  onChangeText={(label) => setServing((s) => ({ ...s, label }))}
                  placeholder="1 Riegel"
                />
              </View>
              <View style={styles.cell}>
                <NumberField
                  label="Menge"
                  value={serving.amount}
                  onChangeText={(amount) => setServing((s) => ({ ...s, amount }))}
                  unit={baseUnit}
                />
              </View>
            </View>
          </Section>

          {msg ? <Banner tone={msg.tone}>{msg.text}</Banner> : null}
          <Button title="Speichern & Menge wählen" onPress={save} disabled={busy} />
          <ThemedText type="footnote" themeColor="textSecondary">
            Eigene Produkte werden auf deinem Gerät gespeichert und bei der Suche zuerst gefunden.
          </ThemedText>
        </ScrollView>
      </ScreenTransition>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: {
    padding: Spacing.three,
    gap: Spacing.three,
    width: '100%',
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
  },
  grid: { flexDirection: 'row', flexWrap: 'wrap', columnGap: Spacing.two, rowGap: Spacing.two },
  cell: { flexBasis: '47%', flexGrow: 1 },
});
