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
  return <View
      style={[styles.card, { backgroundColor: theme.backgroundElement, borderColor: theme.cardBorder }, style]}>
      {children}</View>;
}

/** Gruppierter Abschnitt wie in iOS-Listen: kleine Überschrift, Karte, optionaler Hinweistext darunter. */
export function Section({
  title,
  footer,
  children,
  style,
}: PropsWithChildren<{ title?: string; footer?: ReactNode; style?: StyleProp<ViewStyle> }>) {
  return (
    <View style={styles.section}>
      {title ? (
        <ThemedText type="headline" accessibilityRole="header" style={styles.sectionTitle}>
          {title}
        </ThemedText>
      ) : null}
      <Card style={style}>{children}</Card>
      {footer ? (
        <ThemedText type="footnote" themeColor="textSecondary" style={styles.sectionFooter}>
          {footer}
        </ThemedText>
      ) : null}
    </View>
  );
}

/** Haarlinie zwischen Listenzeilen, links eingerückt wie in iOS. */
export function Separator({ inset = 0 }: { inset?: number }) {
  const theme = useTheme();
  return <View style={[styles.separator, { marginLeft: inset, backgroundColor: theme.separator }]} />;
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
    secondary: theme.fill,
    ghost: 'transparent',
    danger: 'transparent',
  }[variant];
  const fg = {
    primary: theme.onAccent,
    secondary: theme.accentText,
    ghost: theme.accentText,
    danger: theme.danger,
  }[variant];
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      hitSlop={compact ? 4 : undefined}
      style={({ pressed }) => [
        styles.button,
        compact && styles.buttonCompact,
        { backgroundColor: bg, opacity: disabled ? 0.4 : pressed ? 0.75 : 1 },
      ]}>
      {icon}
      <ThemedText type="headline" style={{ color: fg }}>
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
      hitSlop={4}
      style={({ pressed }) => [
        styles.chip,
        {
          backgroundColor: selected ? theme.accentSoft : theme.fill,
          borderColor: selected ? theme.accent : 'transparent',
          opacity: pressed ? 0.7 : 1,
        },
      ]}>
      <ThemedText type="smallBold" style={{ color: selected ? theme.accentText : theme.text }}>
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
    <View style={[styles.segmented, { backgroundColor: theme.fill }]}>
      {options.map((o) => {
        const active = o.value === value;
        return (
          <Pressable
            key={o.value}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
            onPress={() => onChange(o.value)}
            style={[styles.segment, active && [styles.segmentActive, { backgroundColor: theme.backgroundElement }]]}>
            <ThemedText type={active ? 'smallBold' : 'small'} numberOfLines={1}>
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
  accessibilityLabel,
}: {
  label?: string;
  value: string;
  onChangeText: (v: string) => void;
  unit?: string;
  placeholder?: string;
  width?: number;
  /** nur ohne sichtbares `label` nötig */
  accessibilityLabel?: string;
}) {
  const theme = useTheme();
  return (
    <View style={{ gap: Spacing.one, width }}>
      {label ? (
        <ThemedText type="footnote" themeColor="textSecondary" style={styles.fieldLabel}>
          {label}
        </ThemedText>
      ) : null}
      <View style={[styles.inputRow, { backgroundColor: theme.fill }]}>
        <TextInput
          value={value}
          onChangeText={(t) => onChangeText(t.replace(/[^0-9.,-]/g, ''))}
          accessibilityLabel={accessibilityLabel ?? label}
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
        <ThemedText type="footnote" themeColor="textSecondary" style={styles.fieldLabel}>
          {label}
        </ThemedText>
      ) : null}
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={theme.textSecondary}
        style={[styles.inputRow, styles.input, { backgroundColor: theme.fill, color: theme.text }]}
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
      <ThemedText type="small" style={{ color: tone === 'warning' ? theme.warning : theme.accentText }}>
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
  card: {
    borderRadius: 24,
    borderWidth: 1,
    padding: Spacing.three,
    gap: Spacing.two,
    borderCurve: 'continuous',
    boxShadow: '0 6px 20px rgba(10,16,32,0.10)',
  },
  section: { gap: 6 },
  sectionTitle: { paddingHorizontal: Spacing.three, paddingBottom: 2 },
  sectionFooter: { paddingHorizontal: Spacing.three },
  separator: { height: StyleSheet.hairlineWidth },
  track: { width: '100%', borderRadius: 999, overflow: 'hidden' },
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.two,
    minHeight: 50,
    paddingHorizontal: Spacing.four,
    borderRadius: 999,
  },
  buttonCompact: { minHeight: 36, paddingHorizontal: Spacing.three },
  chip: { minHeight: 36, minWidth: 44, borderWidth: 2, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 14, borderRadius: 999 },
  segmented: { flexDirection: 'row', borderRadius: 12, padding: 3 },
  segment: { flex: 1, alignItems: 'center', justifyContent: 'center', minHeight: 38, borderRadius: 9, paddingHorizontal: 4 },
  segmentActive: { boxShadow: '0 1px 4px rgba(0,0,0,0.12)' },
  fieldLabel: { paddingHorizontal: 4 },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 46,
    borderRadius: 12,
    paddingHorizontal: 14,
    gap: Spacing.one,
  },
  input: { flex: 1, minWidth: 0, paddingVertical: 10, fontSize: 17 },
  unit: { flexShrink: 0 },
  banner: { borderRadius: 14, padding: 14 },
});
