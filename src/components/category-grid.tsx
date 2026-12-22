import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { FOOD_CATEGORIES, type FoodCategoryId } from '@/domain/food-db';
import { useTheme } from '@/hooks/use-theme';

export function CategoryGrid({ onSelect }: { onSelect: (id: FoodCategoryId) => void }) {
  const theme = useTheme();
  return (
    <View style={styles.grid}>
      {FOOD_CATEGORIES.map((c) => (
        <Pressable
          key={c.id}
          accessibilityRole="button"
          accessibilityLabel={`Kategorie ${c.label}`}
          onPress={() => onSelect(c.id)}
          style={({ pressed }) => [
            styles.cell,
            { backgroundColor: theme.backgroundElement, borderColor: theme.cardBorder, opacity: pressed ? 0.7 : 1 },
          ]}>
          <ThemedText style={styles.emoji}>{c.emoji}</ThemedText>
          <ThemedText type="small" style={styles.label} numberOfLines={2}>
            {c.label}
          </ThemedText>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  cell: {
    flexGrow: 1,
    flexBasis: '47%',
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 58,
    paddingHorizontal: 14,
    borderRadius: 18,
    borderWidth: 1,
  },
  emoji: { fontSize: 22, lineHeight: 28 },
  label: { flex: 1 },
});
