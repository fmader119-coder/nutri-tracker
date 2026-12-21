import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { formatNumber, Section, Separator } from '@/components/ui/primitives';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

export interface FoodListItem {
  key: string;
  name: string;
  brand?: string | null;
  kcal: number | undefined;
  unit?: 'g' | 'ml';
  onPress: () => void;
}

/** Trefferliste; `onMore` blendet weitere Treffer ein. */
export function FoodList({ title, items, onMore }: { title: string; items: FoodListItem[]; onMore?: () => void }) {
  const theme = useTheme();
  return (
    <Section title={title} style={styles.list}>
      {items.map((r, i) => (
        <View key={r.key}>
          {i > 0 ? <Separator inset={Spacing.three} /> : null}
          <Pressable
            accessibilityRole="button"
            onPress={r.onPress}
            style={({ pressed }) => [styles.item, { backgroundColor: pressed ? theme.fill : 'transparent' }]}>
            <View style={styles.flex}>
              <ThemedText type="smallBold" numberOfLines={2}>
                {r.name}
              </ThemedText>
              {r.brand ? (
                <ThemedText type="footnote" themeColor="textSecondary" numberOfLines={1}>
                  {r.brand}
                </ThemedText>
              ) : null}
            </View>
            {r.kcal != null ? (
              <View style={styles.kcal}>
                <ThemedText type="smallBold" style={styles.tabular}>
                  {`${formatNumber(r.kcal)} kcal`}
                </ThemedText>
                <ThemedText
                  style={[styles.per, { color: theme.textSecondary }]}>{`je 100 ${r.unit ?? 'g'}`}</ThemedText>
              </View>
            ) : null}
          </Pressable>
        </View>
      ))}
      {onMore ? (
        <>
          <Separator inset={Spacing.three} />
          <Pressable
            accessibilityRole="button"
            onPress={onMore}
            style={({ pressed }) => [styles.item, { backgroundColor: pressed ? theme.fill : 'transparent' }]}>
            <ThemedText type="smallBold" style={{ color: theme.accentText }}>
              Mehr anzeigen
            </ThemedText>
          </Pressable>
        </>
      ) : null}
    </Section>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  tabular: { fontVariant: ['tabular-nums'] },
  list: { paddingVertical: 4, paddingHorizontal: 0, gap: 0, overflow: 'hidden' },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: Spacing.three,
    paddingVertical: 10,
    minHeight: 52,
  },
  kcal: { alignItems: 'flex-end' },
  per: { fontSize: 12, lineHeight: 15 },
});
