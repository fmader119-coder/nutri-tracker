import { useEffect, useId, useState, type PropsWithChildren } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import Svg, { Circle, Defs, LinearGradient, Stop } from 'react-native-svg';

import { useReduceMotion } from '@/hooks/use-reduce-motion';
import { useTheme } from '@/hooks/use-theme';

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

/**
 * Fortschritt als Ring (sweep = 1) oder offener Bogen (z. B. sweep = 0.75, Öffnung unten).
 * Füllt sich weich; über dem Ziel (mehr als 5 %) wird er rot. Text daneben nennt immer die Werte.
 */
export function Ring({
  ratio,
  size,
  stroke,
  sweep = 1,
  label,
  children,
}: PropsWithChildren<{ ratio: number; size: number; stroke: number; sweep?: number; label: string }>) {
  const theme = useTheme();
  const reduceMotion = useReduceMotion();
  const gradientId = `ring${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const r = (size - stroke) / 2;
  const length = 2 * Math.PI * r;
  const shown = Math.min(1, Math.max(0, ratio));
  const over = ratio > 1.05;
  const value = useState(() => new Animated.Value(0))[0];

  useEffect(() => {
    if (reduceMotion) return value.setValue(shown);
    const anim = Animated.timing(value, {
      toValue: shown,
      duration: 600,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false,
    });
    anim.start();
    return () => anim.stop();
  }, [shown, reduceMotion, value]);

  const arc = {
    cx: size / 2,
    cy: size / 2,
    r,
    strokeWidth: stroke,
    strokeLinecap: 'round' as const,
    fill: 'none',
    transform: `rotate(${sweep < 1 ? 90 + (1 - sweep) * 180 : -90} ${size / 2} ${size / 2})`,
  };

  return (
    <View
      style={{ width: size, height: size }}
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      accessibilityValue={{ min: 0, max: 100, now: Math.round(shown * 100) }}>
      <Svg width={size} height={size}>
        <Defs>
          <LinearGradient id={gradientId} x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor={over ? theme.danger : theme.accent} />
            <Stop offset="1" stopColor={over ? theme.danger : theme.accentLight} />
          </LinearGradient>
        </Defs>
        <Circle {...arc} stroke={theme.track} strokeDasharray={`${length * sweep} ${length}`} />
        {shown > 0 ? (
          <AnimatedCircle
            {...arc}
            stroke={`url(#${gradientId})`}
            strokeDasharray={`${length} ${length}`}
            strokeDashoffset={value.interpolate({ inputRange: [0, 1], outputRange: [length, length * (1 - sweep)] })}
          />
        ) : null}
      </Svg>
      <View style={styles.center} pointerEvents="none">
        {children}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  center: { position: 'absolute', inset: 0, alignItems: 'center', justifyContent: 'center' },
});
