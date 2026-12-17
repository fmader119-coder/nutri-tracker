/**
 * Kleine, bewusst schlichte UI-Bausteine (keine externe UI-Bibliothek nötig).
 */
import type { PropsWithChildren, ReactNode } from 'react';
import { Pressable, StyleSheet, TextInput, View, type StyleProp, type ViewStyle } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Spacing, type ThemeColor } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

export function Card({ children, style }: PropsWithChildren<{ style?: StyleProp<ViewStyle> }>) {
  const theme = useTheme();
  return <View style={[styles.card, { backgroundColor: theme.backgroundElement }, style]}>{children}</View>;
}

export function ProgressBar({ ratio, color, height = 8 }: { ratio: number; color: ThemeColor; height?: number }) {
  const theme = useTheme();
  const over = ratio > 1.05;
  return (
    <View style={[styles.track, { height, backgroundColor: theme.track }]}>
      <View
        style={{
          width: `${Math.min(1, Math.max(0, ratio)) * 100}%`,
          height,
          borderRadius: height / 2,
          backgroundColor: over ? theme.danger : theme[color],
        }}
      />
    </View>
  );
}

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';

export function Button({
  title,
  onPress,
  variant = 'primary',
  disabled,
  icon,
  compact,
}: {
  title: string;
  onPress: () => void;
  variant?: ButtonVariant;
  disabled?: boolean;
  icon?: ReactNode;
  compact?: boolean;
}) {
  const theme = useTheme();
  const bg = {
    primary: theme.accent,
    secondary: theme.backgroundSelected,
    ghost: 'transparent',
    danger: 'transparent',
  }[variant];
  const fg = {
    primary: theme.background,
    secondary: theme.text,
    ghost: theme.accent,
    danger: theme.danger,
  }[variant];
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        compact && styles.buttonCompact,
        { backgroundColor: bg, opacity: disabled ? 0.4 : pressed ? 0.75 : 1 },
      ]}>
      {icon}
      <ThemedText type="smallBold" style={{ color: fg }}>
        {title}
      </ThemedText>
    </Pressable>
  );
}

export function Chip({
  label,
  selected,
  onPress,
  accessibilityLabel,
}: {
  label: string;
  selected?: boolean;
  onPress?: () => void;
  accessibilityLabel?: string;
}) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ selected }}
      onPress={onPress}
      style={({ pressed }) => [
        styles.chip,
        {
          backgroundColor: selected ? theme.accentSoft : theme.backgroundElement,
          borderColor: selected ? theme.accent : 'transparent',
          opacity: pressed ? 0.7 : 1,
        },
      ]}>
      <ThemedText type="smallBold" style={{ color: selected ? theme.accent : theme.text }}>
        {label}
      </ThemedText>
    </Pressable>
  );
}

export function Segmented<T extends string>({
  options,
  value,
  onChange,
}: {
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
}) {
  const theme = useTheme();
  return (
    <View style={[styles.segmented, { backgroundColor: theme.backgroundSelected }]}>
      {options.map((o) => {
        const active = o.value === value;
        return (
          <Pressable
            key={o.value}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
            onPress={() => onChange(o.value)}
            style={[styles.segment, active && { backgroundColor: theme.background }]}>
            <ThemedText type="small" themeColor={active ? 'text' : 'textSecondary'}>
              {o.label}
            </ThemedText>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Zahleneingabe mit Komma oder Punkt. `value` als String, damit Zwischenstände („1,“) möglich sind. */
export function NumberField({
  label,
  value,
  onChangeText,
  unit,
  placeholder,
  width,
}: {
  label?: string;
  value: string;
  onChangeText: (v: string) => void;
  unit?: string;
  placeholder?: string;
  width?: number;
}) {
  const theme = useTheme();
  return (
    <View style={{ gap: Spacing.one, width }}>
      {label ? (
        <ThemedText type="small" themeColor="textSecondary">
          {label}
        </ThemedText>
      ) : null}
      <View style={[styles.inputRow, { backgroundColor: theme.backgroundSelected }]}>
        <TextInput
          value={value}
          onChangeText={(t) => onChangeText(t.replace(/[^0-9.,-]/g, ''))}
          keyboardType="decimal-pad"
          inputMode="decimal"
          placeholder={placeholder}
          placeholderTextColor={theme.textSecondary}
          style={[styles.input, { color: theme.text }]}
        />
        {unit ? (
          <ThemedText type="small" themeColor="textSecondary" numberOfLines={1} style={styles.unit}>
            {unit}
          </ThemedText>
        ) : null}
      </View>
    </View>
  );
}

export function TextField({
  label,
  value,
  onChangeText,
  placeholder,
}: {
  label?: string;
  value: string;
  onChangeText: (v: string) => void;
  placeholder?: string;
}) {
  const theme = useTheme();
  return (
    <View style={{ gap: Spacing.one }}>
      {label ? (
        <ThemedText type="small" themeColor="textSecondary">
          {label}
        </ThemedText>
      ) : null}
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={theme.textSecondary}
        style={[styles.inputRow, styles.input, { backgroundColor: theme.backgroundSelected, color: theme.text }]}
      />
    </View>
  );
}

export function Banner({ children, tone = 'warning' }: PropsWithChildren<{ tone?: 'warning' | 'info' }>) {
  const theme = useTheme();
  return (
    <View
      style={[
        styles.banner,
        { backgroundColor: tone === 'warning' ? theme.warningSoft : theme.accentSoft },
      ]}>
      <ThemedText type="small" style={{ color: tone === 'warning' ? theme.warning : theme.accent }}>
        {children}
      </ThemedText>
    </View>
  );
}

/** Zahl aus Eingabefeld: „1,5“ → 1.5; leer → undefined */
export function parseNumber(text: string): number | undefined {
  if (!text.trim()) return undefined;
  const n = Number(text.replace(',', '.'));
  return Number.isFinite(n) ? n : undefined;
}

export const formatNumber = (n: number, digits = 0) =>
  n.toLocaleString('de-DE', { maximumFractionDigits: digits, minimumFractionDigits: 0 });

const styles = StyleSheet.create({
  card: { borderRadius: 20, padding: Spacing.three, gap: Spacing.two },
  track: { width: '100%', borderRadius: 999, overflow: 'hidden' },
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.two,
    paddingVertical: 12,
    paddingHorizontal: Spacing.three,
    borderRadius: 14,
  },
  buttonCompact: { paddingVertical: 6, paddingHorizontal: Spacing.two },
  chip: { paddingVertical: 6, paddingHorizontal: 12, borderRadius: 999, borderWidth: 1.5 },
  segmented: { flexDirection: 'row', borderRadius: 10, padding: 2 },
  segment: { flex: 1, alignItems: 'center', paddingVertical: 6, borderRadius: 8 },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 12,
    paddingHorizontal: 12,
    gap: Spacing.one,
  },
  input: { flex: 1, minWidth: 0, paddingVertical: 10, fontSize: 16 },
  unit: { flexShrink: 0 },
  banner: { borderRadius: 12, padding: 12 },
});
