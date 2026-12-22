import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { useTheme } from '@/hooks/use-theme';

export interface SelectProps<T extends string> {
  label: string;
  value: T;
  options: readonly { value: T; label: string }[];
  onChange: (value: T) => void;
  /** Beschriftung nur für Screenreader */
  hideLabel?: boolean;
}

/** Dropdown-Menü. iOS/Android: Liste über dem Inhalt; im Web das Menü des Browsers (select.web.tsx). */
export function Select<T extends string>({ label, value, options, onChange, hideLabel }: SelectProps<T>) {
  const theme = useTheme();
  const [open, setOpen] = useState(false);
  const selected = options.find((o) => o.value === value)?.label ?? '';
  return (
    <View style={styles.wrap}>
      {hideLabel ? null : (
        <ThemedText type="footnote" themeColor="textSecondary" style={styles.label}>
          {label}
        </ThemedText>
      )}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${selected}. Ändern`}
        onPress={() => setOpen(true)}
        style={[styles.field, { backgroundColor: theme.fill }]}>
        <ThemedText type="headline" numberOfLines={1} style={styles.flex}>
          {selected}
        </ThemedText>
        <ThemedText style={{ color: theme.textSecondary }}>▾</ThemedText>
      </Pressable>
      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable accessibilityLabel="Schließen" style={styles.backdrop} onPress={() => setOpen(false)}>
          <View style={[styles.menu, { backgroundColor: theme.backgroundElement }]}>
            <ScrollView>
              {options.map((o) => (
                <Pressable
                  key={o.value}
                  accessibilityRole="menuitem"
                  accessibilityState={{ selected: o.value === value }}
                  onPress={() => {
                    setOpen(false);
                    onChange(o.value);
                  }}
                  style={({ pressed }) => [styles.item, { backgroundColor: pressed ? theme.fill : 'transparent' }]}>
                  <ThemedText type={o.value === value ? 'headline' : 'default'} style={styles.flex}>
                    {o.label}
                  </ThemedText>
                  {o.value === value ? <ThemedText style={{ color: theme.accentText }}>✓</ThemedText> : null}
                </Pressable>
              ))}
            </ScrollView>
          </View>
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  wrap: { flex: 1, minWidth: 0, gap: 4 },
  label: { paddingHorizontal: 4 },
  field: { flexDirection: 'row', alignItems: 'center', minHeight: 46, borderRadius: 12, paddingHorizontal: 14, gap: 6 },
  backdrop: { flex: 1, justifyContent: 'center', padding: 32, backgroundColor: 'rgba(0,0,0,0.45)' },
  menu: { borderRadius: 20, paddingVertical: 6, maxHeight: 440, overflow: 'hidden' },
  item: { flexDirection: 'row', alignItems: 'center', minHeight: 48, paddingHorizontal: 20 },
});
