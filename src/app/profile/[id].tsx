import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { ScreenTransition } from '@/components/ui/screen-transition';
import {
  Banner,
  Button,
  Card,
  formatNumber,
  NumberField,
  parseNumber,
  Segmented,
  TextField,
} from '@/components/ui/primitives';
import { Spacing, type ThemeColor } from '@/constants/theme';
import { refreshSnapshotIfUsing } from '@/data/day-plans';
import { archiveProfile, createProfile, duplicateProfile, getProfile, updateProfile } from '@/data/profiles';
import { setSetting } from '@/data/settings';
import { db } from '@/db/client';
import { todayKey } from '@/domain/dates';
import { FALLBACK_SPEC } from '@/domain/day-plan';
import {
  describeWarning,
  MACRO_KEYS,
  resolveGoalSpec,
  validateGoalSpec,
  type GoalSpec,
  type MacroKey,
  type MacroMode,
  type MacroTarget,
} from '@/domain/goals';
import { useBodyWeight, useProfiles } from '@/hooks/use-day';
import { useTheme } from '@/hooks/use-theme';

const MODE_OPTIONS: { value: MacroMode; label: string }[] = [
  { value: 'grams', label: 'g' },
  { value: 'percent', label: '%' },
  { value: 'perKg', label: 'g/kg' },
  { value: 'remainder', label: 'Rest' },
];
const MACRO_LABEL: Record<MacroKey, string> = { protein: 'Protein', carbs: 'Kohlenhydrate', fat: 'Fett' };
const MACRO_COLOR: Record<MacroKey, ThemeColor> = { protein: 'protein', carbs: 'carbs', fat: 'fat' };

type MacroForm = { mode: MacroMode; value: string };
type Form = {
  name: string;
  emoji: string;
  energy: string;
  fiber: string;
  macros: Record<MacroKey, MacroForm>;
};

const toForm = (name: string, emoji: string, spec: GoalSpec): Form => ({
  name,
  emoji,
  energy: String(spec.energyKcal),
  fiber: spec.fiberG !== undefined ? String(spec.fiberG) : '',
  macros: Object.fromEntries(
    MACRO_KEYS.map((k) => {
      const t = spec[k];
      return [k, { mode: t.mode, value: t.mode === 'remainder' ? '' : String(t.value).replace('.', ',') }];
    }),
  ) as Record<MacroKey, MacroForm>,
});

const toSpec = (f: Form, base?: GoalSpec): GoalSpec => {
  const macro = (m: MacroForm): MacroTarget =>
    m.mode === 'remainder' ? { mode: 'remainder' } : { mode: m.mode, value: parseNumber(m.value) ?? 0 };
  return {
    ...base,
    energyKcal: parseNumber(f.energy) ?? 0,
    protein: macro(f.macros.protein),
    carbs: macro(f.macros.carbs),
    fat: macro(f.macros.fat),
    fiberG: parseNumber(f.fiber),
  };
};

export default function ProfileEditor() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const isNew = id === 'new';
  const theme = useTheme();
  const weight = useBodyWeight(todayKey());
  const { settings } = useProfiles();
  const [existing] = useState(() => (isNew ? null : getProfile(db, id)));
  const [form, setForm] = useState<Form>(() =>
    existing ? toForm(existing.name, existing.emoji, existing.spec) : toForm('', '🎯', FALLBACK_SPEC),
  );
  const [errors, setErrors] = useState<string[]>([]);

  const spec = toSpec(form, existing?.spec);
  const preview = resolveGoalSpec(spec, { bodyWeightKg: weight });
  const setMacro = (k: MacroKey, patch: Partial<MacroForm>) =>
    setForm((f) => ({ ...f, macros: { ...f.macros, [k]: { ...f.macros[k], ...patch } } }));

  const save = () => {
    const errs = validateGoalSpec(spec);
    if (!form.name.trim()) errs.unshift('Bitte einen Namen vergeben.');
    if (errs.length) return setErrors(errs);
    const input = { name: form.name, emoji: form.emoji.trim() || '🎯', spec };
    if (existing) {
      updateProfile(db, existing.id, input);
      // Profiländerungen gelten ab heute; vergangene Tage bleiben eingefroren.
      refreshSnapshotIfUsing(db, todayKey(), existing.id);
    } else {
      createProfile(db, input);
    }
    router.back();
  };

  if (!isNew && !existing) {
    return (
      <ThemedView style={[styles.flex, styles.content]}>
        <ThemedText>Profil nicht gefunden.</ThemedText>
      </ThemedView>
    );
  }

  return (
    <ThemedView style={styles.flex}>
      <ScreenTransition kind="push">
        <Stack.Screen options={{ title: isNew ? 'Neues Profil' : form.name || 'Profil' }} />
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <View style={styles.row}>
            <View style={{ width: 72 }}>
              <TextField label="Symbol" value={form.emoji} onChangeText={(emoji) => setForm({ ...form, emoji })} />
            </View>
            <View style={styles.flex}>
              <TextField
                label="Name"
                value={form.name}
                onChangeText={(name) => setForm({ ...form, name })}
                placeholder="z. B. 2× Training"
              />
            </View>
          </View>

          <NumberField
            label="Kalorienziel"
            value={form.energy}
            onChangeText={(energy) => setForm({ ...form, energy })}
            unit="kcal"
          />

          {MACRO_KEYS.map((k) => (
            <Card key={k}>
              <View style={styles.macroHeader}>
                <View style={[styles.dot, { backgroundColor: theme[MACRO_COLOR[k]] }]} />
                <ThemedText type="smallBold" style={styles.flex}>
                  {MACRO_LABEL[k]}
                </ThemedText>
                <ThemedText type="smallBold">= {formatNumber(preview[k])} g</ThemedText>
              </View>
              <Segmented
                options={MODE_OPTIONS}
                value={form.macros[k].mode}
                onChange={(mode) => setMacro(k, { mode })}
              />
              {form.macros[k].mode !== 'remainder' ? (
                <NumberField
                  value={form.macros[k].value}
                  onChangeText={(value) => setMacro(k, { value })}
                  unit={{ grams: 'g', percent: '% der kcal', perKg: 'g pro kg', remainder: '' }[form.macros[k].mode]}
                />
              ) : (
                <ThemedText type="small" themeColor="textSecondary">
                  Füllt die restlichen Kalorien auf.
                </ThemedText>
              )}
            </Card>
          ))}

          <NumberField
            label="Ballaststoffe (optional)"
            value={form.fiber}
            onChangeText={(fiber) => setForm({ ...form, fiber })}
            unit="g"
          />

          {preview.warnings.map((w, i) => (
            <Banner key={i}>{describeWarning(w)}</Banner>
          ))}
          {errors.map((e, i) => (
            <Banner key={`e${i}`}>{e}</Banner>
          ))}

          <Button title="Speichern" onPress={save} />
          {existing ? (
            <View style={styles.actions}>
              {settings.defaultProfileId !== existing.id ? (
                <Button
                  variant="ghost"
                  title="Als Standard"
                  onPress={() => setSetting(db, 'defaultProfileId', existing.id)}
                />
              ) : null}
              <Button
                variant="ghost"
                title="Duplizieren"
                onPress={() => {
                  duplicateProfile(db, existing.id);
                  router.back();
                }}
              />
              <Button
                variant="danger"
                title="Archivieren"
                onPress={() => {
                  archiveProfile(db, existing.id);
                  router.back();
                }}
              />
            </View>
          ) : null}
        </ScrollView>
      </ScreenTransition>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: { padding: Spacing.three, gap: Spacing.three, paddingBottom: Spacing.six },
  row: { flexDirection: 'row', gap: Spacing.two },
  macroHeader: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  dot: { width: 10, height: 10, borderRadius: 5 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: Spacing.two },
});
