import { Image } from 'expo-image';
import { router, Stack } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { estimateFoodPhoto, useAi, type LabelImage, type PhotoFood } from '@/ai';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { AmountRuler } from '@/components/ui/amount-ruler';
import {
  Banner,
  Button,
  formatNumber,
  NumberField,
  parseNumber,
  Section,
  Separator,
  TextField,
} from '@/components/ui/primitives';
import { ScreenTransition } from '@/components/ui/screen-transition';
import { MaxContentWidth, Spacing } from '@/constants/theme';
import { addTo } from '@/data/collections';
import { db } from '@/db/client';
import { MEAL_LABEL_DE, sumItems, type FoodItem } from '@/domain/diary';
import { scaleNutrients } from '@/domain/nutrients';
import { goBack, useAddTarget } from '@/hooks/use-add-target';
import { useTheme } from '@/hooks/use-theme';
import { peekPendingPhoto } from '@/lib/pending-photo';
import { pickLabelImage } from '@/lib/pick-image';

/** Ein Auftrag an die KI; jeder neue (anderes Foto, anderer Hinweis) löst den vorigen ab. */
interface Job {
  image: LabelImage;
  hint: string;
}
interface Result {
  job: Job;
  foods: { food: PhotoFood; amount: string }[];
  note: string;
  error?: string;
}

const toFoodItem = ({ food, amount }: Result['foods'][number]): FoodItem => {
  const n = parseNumber(amount) ?? 0;
  return {
    foodId: null,
    name: food.name,
    brand: 'KI-Schätzung',
    amount: n,
    baseUnit: food.baseUnit,
    servingLabel: null,
    servingCount: null,
    nutrients: scaleNutrients(food.per100, n / 100),
  };
};

/** Foto von Essen: Die KI schätzt Bestandteile, Mengen und Nährwerte; vor dem Eintragen lässt sich alles anpassen. */
export default function PhotoFoodScreen() {
  const { target, params } = useAddTarget();
  const theme = useTheme();
  const ai = useAi();
  const [job, setJob] = useState<Job | null>(() => {
    const image = peekPendingPhoto();
    return image && { image, hint: '' };
  });
  const [result, setResult] = useState<Result | null>(null);
  const [hint, setHint] = useState('');
  const [error, setError] = useState<string | null>(null);
  const done = job && result?.job === job ? result : null;
  const busy = !!job && !done;

  useEffect(() => {
    if (!job) return;
    let alive = true;
    estimateFoodPhoto(job.image, job.hint).then(
      (r) =>
        alive &&
        setResult({ job, note: r.note, foods: r.foods.map((food) => ({ food, amount: String(food.amount) })) }),
      (e) => alive && setResult({ job, note: '', foods: [], error: (e as Error).message }),
    );
    return () => {
      alive = false;
    };
  }, [job]);

  const retake = async () => {
    setError(null);
    try {
      const image = await pickLabelImage();
      if (image) setJob({ image, hint });
    } catch (e) {
      setError((e as Error).message);
    }
  };
  const update = (foods: Result['foods']) => done && setResult({ ...done, foods });
  const setAmount = (index: number, amount: string) =>
    done && update(done.foods.map((f, i) => (i === index ? { ...f, amount } : f)));

  const items = (done?.foods ?? []).map(toFoodItem);
  const total = sumItems(items);
  const save = () => {
    try {
      addTo(
        db,
        target,
        items.filter((i) => i.amount! > 0),
      );
      goBack(params);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <ThemedView style={styles.flex}>
      <Stack.Screen options={{ title: 'Essen vom Foto' }} />
      <ScreenTransition kind="modal">
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          {!ai.provider ? (
            <>
              <Banner tone="info">
                Für die Schätzung vom Foto brauchst du einmalig einen KI-Schlüssel. Der von Gemini ist kostenlos.
              </Banner>
              <Button title="Schlüssel einrichten" onPress={() => router.push('/ai-settings')} />
            </>
          ) : null}

          {job ? (
            <View>
              <Image
                source={{ uri: `data:${job.image.mediaType};base64,${job.image.data}` }}
                contentFit="cover"
                accessibilityLabel="Dein Foto"
                style={styles.photo}
              />
              {busy ? (
                <View style={styles.overlay} accessibilityLiveRegion="polite">
                  <ActivityIndicator color="#fff" />
                  <ThemedText type="smallBold" style={styles.overlayText}>
                    {`${ai.name} schätzt …`}
                  </ThemedText>
                </View>
              ) : null}
            </View>
          ) : null}

          {done?.error ? <Banner>{done.error}</Banner> : null}

          {done?.foods.length ? (
            <Section
              title="Geschätzt"
              style={styles.list}
              footer={`${done.note ? `${done.note} ` : ''}Schätzungen vom Foto können deutlich danebenliegen. Passe die Mengen an, wenn du sie kennst.`}>
              {done.foods.map((f, i) => {
                const n = items[i].nutrients;
                return (
                  <View key={i}>
                    {i > 0 ? <Separator inset={Spacing.three} /> : null}
                    <View style={styles.item}>
                      <View style={styles.flex}>
                        <ThemedText type="smallBold" numberOfLines={2}>
                          {f.food.name}
                        </ThemedText>
                        <ThemedText type="footnote" style={styles.tabular}>
                          {`${formatNumber(Math.round(n.energyKcal ?? 0))} kcal`}
                        </ThemedText>
                        <ThemedText type="footnote" themeColor="textSecondary" style={styles.tabular}>
                          {macros(n)}
                        </ThemedText>
                      </View>
                      <NumberField
                        width={104}
                        value={f.amount}
                        accessibilityLabel={`Menge ${f.food.name}`}
                        onChangeText={(amount) => setAmount(i, amount)}
                        unit={f.food.baseUnit}
                      />
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`${f.food.name} entfernen`}
                        hitSlop={8}
                        onPress={() => update(done.foods.filter((_, j) => j !== i))}
                        style={({ pressed }) => [
                          styles.remove,
                          { backgroundColor: theme.fill, opacity: pressed ? 0.6 : 1 },
                        ]}>
                        <ThemedText style={[styles.removeLabel, { color: theme.textSecondary }]}>✕</ThemedText>
                      </Pressable>
                    </View>
                    <AmountRuler value={parseNumber(f.amount)} onChange={(v) => setAmount(i, String(v))} />
                  </View>
                );
              })}
              <Separator />
              <View style={styles.item}>
                <ThemedText type="headline" style={styles.flex}>
                  Zusammen
                </ThemedText>
                <View style={styles.total}>
                  <ThemedText type="headline" style={styles.tabular}>
                    {`${formatNumber(Math.round(total.energyKcal ?? 0))} kcal`}
                  </ThemedText>
                  <ThemedText type="footnote" themeColor="textSecondary" style={styles.tabular}>
                    {macros(total)}
                  </ThemedText>
                </View>
              </View>
            </Section>
          ) : null}

          {error ? <Banner>{error}</Banner> : null}
          {done?.foods.length ? (
            <Button
              title={target.draft ? 'Hinzufügen' : `Zu ${MEAL_LABEL_DE[target.meal]} hinzufügen`}
              onPress={save}
              disabled={!((total.energyKcal ?? 0) > 0)}
            />
          ) : null}

          {done ? (
            <Section title="Stimmt nicht ganz?">
              <TextField
                label="Hinweis für die Schätzung"
                value={hint}
                onChangeText={setHint}
                placeholder="z. B. 250 g Nudeln, viel Öl"
              />
              <Button
                title="Neu schätzen"
                variant="secondary"
                onPress={() => setJob({ image: done.job.image, hint })}
              />
            </Section>
          ) : null}
          {ai.provider && !busy ? (
            <Button
              title={job ? 'Anderes Foto' : 'Foto aufnehmen'}
              variant={job ? 'ghost' : 'primary'}
              onPress={retake}
            />
          ) : null}
          {ai.provider ? (
            <ThemedText type="footnote" themeColor="textSecondary" style={styles.note}>
              {ai.provider === 'gemini'
                ? 'Das Foto wird zum Schätzen an Google Gemini geschickt. Im Gratis-Kontingent kann Google Eingaben zur Verbesserung seiner Produkte nutzen. In der App wird das Foto nicht gespeichert.'
                : `Das Foto wird zum Schätzen an ${ai.name} geschickt. In der App wird es nicht gespeichert.`}
            </ThemedText>
          ) : null}
        </ScrollView>
      </ScreenTransition>
    </ThemedView>
  );
}

const macros = (n: { carbs?: number; protein?: number; fat?: number }) =>
  `KH ${formatNumber(n.carbs ?? 0)} · E ${formatNumber(n.protein ?? 0)} · F ${formatNumber(n.fat ?? 0)} g`;

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  tabular: { fontVariant: ['tabular-nums'] },
  content: {
    padding: Spacing.three,
    gap: Spacing.three,
    paddingBottom: Spacing.six,
    width: '100%',
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
  },
  photo: { width: '100%', height: 230, borderRadius: 24 },
  overlay: {
    position: 'absolute',
    inset: 0,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: 'rgba(0,0,0,0.5)',
  },
  overlayText: { color: '#fff' },
  list: { paddingVertical: 4, paddingHorizontal: 0, gap: 0, overflow: 'hidden' },
  item: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: Spacing.three, paddingVertical: 10 },
  remove: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  removeLabel: { fontSize: 12, lineHeight: 14, fontWeight: 600 },
  total: { alignItems: 'flex-end' },
  note: { paddingHorizontal: Spacing.three },
});
