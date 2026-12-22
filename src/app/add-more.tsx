import { router, Stack } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { AddIcon, type AddIconName } from '@/components/add-icons';
import { CategoryGrid } from '@/components/category-grid';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Section, Separator } from '@/components/ui/primitives';
import { ScreenTransition } from '@/components/ui/screen-transition';
import { MaxContentWidth, Spacing } from '@/constants/theme';
import { startMealTemplate, startRecipe } from '@/data/collections';
import { pickItem } from '@/data/diary';
import { db } from '@/db/client';
import { MEAL_LABEL_DE } from '@/domain/diary';
import { useAddTarget } from '@/hooks/use-add-target';
import { useDay } from '@/hooks/use-day';
import { useTheme } from '@/hooks/use-theme';

interface Option {
  icon: AddIconName;
  title: string;
  text: string;
  onPress: () => void;
}

/** Weitere Wege, etwas einzutragen. Jede Auswahl ersetzt dieses Menü, zurück geht es zur Liste. */
export default function AddMoreScreen() {
  const { target, params } = useAddTarget();
  const theme = useTheme();
  const items = useDay(target.date).entries.filter((e) => e.meal === target.meal);
  const label = MEAL_LABEL_DE[target.meal];

  const list = (extra: { kind?: string; category?: string }) =>
    router.dismissTo({ pathname: '/add-entry', params: { ...params, ...extra } });

  const enter: Option[] = [
    {
      icon: 'quick',
      title: 'Nur Kalorien & Makros',
      text: 'Werte direkt eintippen, ohne Lebensmittel',
      onPress: () => router.replace({ pathname: '/quick-entry', params }),
    },
    {
      icon: 'history',
      title: 'Frühere Mahlzeit übernehmen',
      text: `${label} von einem anderen Tag oder gespeichert`,
      onPress: () => list({ kind: 'meals' }),
    },
  ];
  const create: Option[] = [
    {
      icon: 'product',
      title: 'Neues Lebensmittel',
      text: 'Von Hand oder per Foto der Nährwerttabelle',
      onPress: () => router.replace({ pathname: '/food-new', params }),
    },
    // Aus einem Rezept heraus kein zweites anfangen: Es gibt nur einen Entwurf
    ...(target.draft
      ? []
      : [
          {
            icon: 'recipe' as const,
            title: 'Neues Rezept',
            text: 'Zutaten sammeln, Portionen festlegen',
            onPress: () => {
              startRecipe(db);
              router.replace({ pathname: '/collection', params });
            },
          },
          {
            icon: 'meal' as const,
            title: 'Mahlzeit speichern',
            text: items.length
              ? `Dein ${label} mit ${items.length} ${items.length === 1 ? 'Eintrag' : 'Einträgen'} für später merken`
              : 'Mehrere Lebensmittel, die du oft zusammen isst',
            onPress: () => {
              startMealTemplate(db, items.map(pickItem));
              router.replace({ pathname: '/collection', params });
            },
          },
        ]),
  ];
  const colors: Partial<Record<AddIconName, string>> = {
    quick: theme.phaseAmber,
    history: theme.phaseBlue,
    product: theme.phaseGreen,
    recipe: theme.phaseAmber,
    meal: theme.phaseViolet,
  };

  const section = (title: string, options: Option[]) => (
    <Section title={title} style={styles.list}>
      {options.map((o, i) => (
        <View key={o.title}>
          {i > 0 ? <Separator inset={62} /> : null}
          <Pressable
            accessibilityRole="button"
            onPress={o.onPress}
            style={({ pressed }) => [styles.item, { backgroundColor: pressed ? theme.fill : 'transparent' }]}>
            <AddIcon name={o.icon} color={colors[o.icon] ?? theme.accentText} on={theme.backgroundElement} size={30} />
            <View style={styles.flex}>
              <ThemedText type="headline">{o.title}</ThemedText>
              <ThemedText type="footnote" themeColor="textSecondary">
                {o.text}
              </ThemedText>
            </View>
            <ThemedText style={{ color: theme.textSecondary }}>›</ThemedText>
          </Pressable>
        </View>
      ))}
    </Section>
  );

  return (
    <ThemedView style={styles.flex}>
      <Stack.Screen options={{ title: target.draft ? 'Mehr' : `Mehr für ${label}` }} />
      <ScreenTransition kind="modal">
        <ScrollView contentContainerStyle={styles.content}>
          {section('Eintragen', enter)}
          {section('Anlegen', create)}
          <ThemedText type="footnote" themeColor="textSecondary" style={styles.title}>
            NACH KATEGORIE STÖBERN
          </ThemedText>
          <CategoryGrid onSelect={(category) => list({ category })} />
        </ScrollView>
      </ScreenTransition>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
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
    gap: Spacing.three,
    paddingHorizontal: Spacing.three,
    paddingVertical: 12,
    minHeight: 64,
  },
  title: { paddingHorizontal: Spacing.three, letterSpacing: 0.3, marginBottom: -8 },
});
