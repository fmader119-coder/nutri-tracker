import { Pressable, StyleSheet } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { useTheme } from '@/hooks/use-theme';

/** Runder Knopf zum Blättern (‹ ›) oder für Schritte (− +). */
export function NavButton({ label, onPress, a11y }: { label: string; onPress: () => void; a11y: string }) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={a11y}
      onPress={onPress}
      style={({ pressed }) => [styles.button, { backgroundColor: theme.fill, opacity: pressed ? 0.6 : 1 }]}>
      <ThemedText style={[styles.label, { color: theme.accentText }]}>{label}</ThemedText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  label: { fontSize: 26, lineHeight: 30, fontWeight: 500, marginTop: -2 },
});
