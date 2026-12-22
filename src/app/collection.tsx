import { router, Stack } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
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
import { deleteMealTemplate, parseDraft, saveMealTemplate, setDraft, type CollectionDraft } from '@/data/collections';
import { pickItem } from '@/data/diary';
import { deleteFood, saveRecipe } from '@/data/foods';
import { db } from '@/db/client';
import { formatAmount, sumItems } from '@/domain/diary';
import { goBack, useAddTarget } from '@/hooks/use-add-target';
import { useTheme } from '@/hooks/use-theme';
import { useLocalValue } from '@/hooks/use-training';

/** Rezept oder Mahlzeit anlegen und ändern. Gearbeitet wird am Entwurf (data/collections.ts). */
export default function CollectionScreen() {
  const { params } = useAddTarget();
  const draft = parseDraft(useLocalValue('collectionDraft'));
  return (
    <ThemedView style={styles.flex}>
      <Stack.Screen
        options={{
          title: draft
            ? `${draft.kind === 'recipe' ? 'Rezept' : 'Mahlzeit'} ${draft.id ? 'bearbeiten' : 'anlegen'}`
            : 'Anlegen',
        }}
      />
      {draft ? (
        <Editor
          draft={draft}
          onClose={() => goBack(params)}
          onAdd={() => router.push({ pathname: '/add-entry', params: { ...params, to: 'draft' } })}
        />
      ) : null}
    </ThemedView>
  );
}

function Editor({ draft, onClose, onAdd }: { draft: CollectionDraft; onClose: () => void; onAdd: () => void }) {
  const theme = useTheme();
  const recipe = draft.kind === 'recipe';
  const [name, setName] = useState(draft.name);
  const [portions, setPortions] = useState(draft.portions);
  const [error, setError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState(false);

  const count = recipe ? (parseNumber(portions) ?? 0) : 1;
  const total = sumItems(draft.items);
  const per = (v: number | undefined) => (count > 0 ? (v ?? 0) / count : 0);

  const close = () => {
    // Erst zurück, dann leeren: So blitzt kein leerer Bildschirm auf
    onClose();
    setDraft(db, null);
  };
  const save = () => {
    try {
      const items = draft.items.map(pickItem);
      if (recipe) saveRecipe(db, { id: draft.id, name, recipe: { portions: count, items } });
      else saveMealTemplate(db, { id: draft.id, name, items });
      close();
    } catch (e) {
      setError((e as Error).message);
    }
  };
  const discard = () => {
    if (!confirm && (draft.id || draft.items.length)) return setConfirm(true);
    if (draft.id) {
      if (recipe) deleteFood(db, draft.id);
      else deleteMealTemplate(db, draft.id);
    }
    close();
  };

  return (
    <ScreenTransition kind="modal">
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Section>
          <TextField
            label="Name"
            value={name}
            onChangeText={(t) => {
              setName(t);
              setDraft(db, { ...draft, name: t });
            }}
            placeholder={recipe ? 'z. B. Chili sin Carne' : 'z. B. Porridge mit Whey'}
          />
          {recipe ? (
            <NumberField
              label="Ergibt"
              value={portions}
              onChangeText={(t) => {
                setPortions(t);
                setDraft(db, { ...draft, portions: t });
              }}
              unit={count === 1 ? 'Portion' : 'Portionen'}
            />
          ) : null}
        </Section>

        <Section title={recipe ? 'Zutaten' : 'Lebensmittel'} style={styles.list}>
          {draft.items.map((item, i) => (
            <View key={item.key}>
              {i > 0 ? <Separator inset={Spacing.three} /> : null}
              <View style={styles.item}>
                <View style={styles.flex}>
                  <ThemedText type="smallBold" numberOfLines={2}>
                    {item.name}
                  </ThemedText>
                  <ThemedText type="footnote" themeColor="textSecondary" numberOfLines={1}>
                    {[item.brand, formatAmount(item)].filter(Boolean).join(' · ')}
                  </ThemedText>
                </View>
                <ThemedText type="small" style={styles.tabular}>
                  {`${formatNumber(Math.round(item.nutrients.energyKcal ?? 0))} kcal`}
                </ThemedText>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`${item.name} entfernen`}
                  hitSlop={8}
                  onPress={() => setDraft(db, { ...draft, items: draft.items.filter((x) => x.key !== item.key) })}
                  style={({ pressed }) => [styles.remove, { backgroundColor: theme.fill, opacity: pressed ? 0.6 : 1 }]}>
                  <ThemedText style={[styles.removeLabel, { color: theme.textSecondary }]}>✕</ThemedText>
                </Pressable>
              </View>
            </View>
          ))}
          {draft.items.length ? <Separator inset={Spacing.three} /> : null}
          <Pressable
            accessibilityRole="button"
            onPress={onAdd}
            style={({ pressed }) => [styles.item, { backgroundColor: pressed ? theme.fill : 'transparent' }]}>
            <ThemedText type="headline" style={{ color: theme.accentText }}>
              {recipe ? '+  Zutat hinzufügen' : '+  Lebensmittel hinzufügen'}
            </ThemedText>
          </Pressable>
        </Section>

        {draft.items.length ? (
          <Section title={recipe ? 'Pro Portion' : 'Zusammen'}>
            <View style={styles.values}>
              {(
                [
                  ['Kalorien', per(total.energyKcal), 'kcal'],
                  ['Kohlenhydrate', per(total.carbs), 'g'],
                  ['Eiweiß', per(total.protein), 'g'],
                  ['Fett', per(total.fat), 'g'],
                ] as const
              ).map(([label, v, unit]) => (
                <View key={label} style={styles.value}>
                  <ThemedText type="headline" style={styles.tabular}>
                    {`${formatNumber(Math.round(v))} ${unit}`}
                  </ThemedText>
                  <ThemedText type="footnote" themeColor="textSecondary">
                    {label}
                  </ThemedText>
                </View>
              ))}
            </View>
          </Section>
        ) : null}

        {error ? <Banner>{error}</Banner> : null}
        <Button title="Speichern" onPress={save} />
        <Button
          title={
            confirm ? (draft.id ? 'Wirklich löschen?' : 'Wirklich verwerfen?') : draft.id ? 'Löschen' : 'Verwerfen'
          }
          variant="danger"
          onPress={discard}
        />
      </ScrollView>
    </ScreenTransition>
  );
}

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
  list: { paddingVertical: 4, paddingHorizontal: 0, gap: 0, overflow: 'hidden' },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: Spacing.three,
    paddingVertical: 10,
    minHeight: 54,
  },
  remove: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  removeLabel: { fontSize: 12, lineHeight: 14, fontWeight: 600 },
  values: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 12 },
  value: { flexBasis: '50%', flexGrow: 1 },
});
