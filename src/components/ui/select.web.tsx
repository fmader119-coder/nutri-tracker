import { useId } from 'react';
import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Fonts } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

import type { SelectProps } from './select';

/** Echtes <select>: öffnet auf dem iPhone das gewohnte Systemmenü und ist per Tastatur bedienbar. */
export function Select<T extends string>({ label, value, options, onChange, hideLabel }: SelectProps<T>) {
  const theme = useTheme();
  const id = useId();
  return (
    <View style={styles.wrap}>
      {hideLabel ? null : (
        <label htmlFor={id}>
          <ThemedText type="footnote" themeColor="textSecondary" style={styles.label}>
            {label}
          </ThemedText>
        </label>
      )}
      <View>
        <select
          id={id}
          aria-label={hideLabel ? label : undefined}
          value={value}
          onChange={(e) => onChange(e.target.value as T)}
          style={{
            appearance: 'none',
            WebkitAppearance: 'none',
            width: '100%',
            height: 46,
            border: 'none',
            borderRadius: 12,
            padding: '0 24px 0 12px',
            backgroundColor: theme.fill,
            color: theme.text,
            fontFamily: Fonts?.sans,
            fontSize: 16, // kleiner würde Safari beim Antippen hineinzoomen
            fontWeight: 600,
            textOverflow: 'ellipsis',
          }}>
          {options.map((o) => (
            <option key={o.value} value={o.value} style={{ backgroundColor: theme.backgroundElement }}>
              {o.label}
            </option>
          ))}
        </select>
        <View pointerEvents="none" style={styles.arrow}>
          <ThemedText style={{ color: theme.textSecondary }}>▾</ThemedText>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, minWidth: 0, gap: 4 },
  label: { paddingHorizontal: 4 },
  arrow: { position: 'absolute', right: 10, top: 0, bottom: 0, justifyContent: 'center' },
});
