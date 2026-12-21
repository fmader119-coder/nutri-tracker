import type { ReactNode } from 'react';
import { Pressable, StyleSheet } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { useTheme } from '@/hooks/use-theme';

/** Runder Knopf zum Blättern (‹ ›), für Schritte (− +) oder mit eigenem Symbol. */
export function NavButton({
  label,
  icon,
  onPress,
  a11y,
  disabled,
}: {
  label?: string;
  icon?: ReactNode;
  onPress: () => void;
  a11y: string;
  disabled?: boolean;
}) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={a11y}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: theme.fill, opacity: disabled ? 0.35 : pressed ? 0.6 : 1 },
      ]}>
      {icon ?? <ThemedText style={[styles.label, { color: theme.accentText }]}>{label}</ThemedText>}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  label: { fontSize: 26, lineHeight: 30, fontWeight: 500, marginTop: -2 },
});
