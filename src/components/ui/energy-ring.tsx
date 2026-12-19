import { StyleSheet, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';

import { ThemedText } from '@/components/themed-text';
import { formatNumber } from '@/components/ui/primitives';
import { useTheme } from '@/hooks/use-theme';

/**
 * Tagesbudget als Ring – dieselbe Form wie im App-Icon.
 * Über dem Ziel wird der Ring rot und die Zahl zeigt, wie viel zu viel es ist.
 */
export function EnergyRing({
  consumed,
  target,
  size = 168,
  stroke = 14,
}: {
  consumed: number;
  target: number;
  size?: number;
  stroke?: number;
}) {
  const theme = useTheme();
  const remaining = Math.round(target - consumed);
  const ratio = target > 0 ? consumed / target : 0;
  const over = remaining < 0;
  const r = (size - stroke) / 2;
  const circumference = 2 * Math.PI * r;
  const shown = Math.min(1, Math.max(0, ratio));

  return (
    <View
      style={{ width: size, height: size }}
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={
        over
          ? `${formatNumber(-remaining)} Kilokalorien über dem Ziel`
          : `${formatNumber(remaining)} von ${formatNumber(target)} Kilokalorien übrig`
      }
      accessibilityValue={{ min: 0, max: 100, now: Math.round(shown * 100) }}>
      <Svg width={size} height={size}>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={theme.track} strokeWidth={stroke} fill="none" />
        {shown > 0 ? (
          <Circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            stroke={over ? theme.danger : theme.accent}
            strokeWidth={stroke}
            strokeLinecap="round"
            fill="none"
            strokeDasharray={`${circumference} ${circumference}`}
            strokeDashoffset={circumference * (1 - shown)}
            transform={`rotate(-90 ${size / 2} ${size / 2})`}
          />
        ) : null}
      </Svg>
      <View style={styles.center} pointerEvents="none">
        <ThemedText style={[styles.number, over && { color: theme.danger }]}>
          {formatNumber(Math.abs(remaining))}
        </ThemedText>
        <ThemedText type="footnote" themeColor="textSecondary">
          {over ? 'kcal zu viel' : 'kcal übrig'}
        </ThemedText>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  center: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' },
  number: { fontSize: 36, lineHeight: 42, fontWeight: 700, fontVariant: ['tabular-nums'], letterSpacing: -0.5 },
});
