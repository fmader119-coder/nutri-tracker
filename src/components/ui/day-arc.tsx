import { useEffect, useState, type PropsWithChildren } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { MealIcon } from '@/components/ui/meal-icon';
import { MEAL_LABEL_DE, type Meal, type Progress } from '@/domain/diary';
import { useReduceMotion } from '@/hooks/use-reduce-motion';
import { useTheme } from '@/hooks/use-theme';

const AnimatedPath = Animated.createAnimatedComponent(Path);

/** Abstand zwischen zwei Mahlzeiten in px */
const GAP = 3;

export const dayArcHeight = (width: number, stroke: number) => width / 2 + stroke / 2;

/**
 * Tagesbogen: Jede Mahlzeit ist ein Stück des Bogens, so lang wie ihr Anteil am Tagesziel, und füllt sich mit dem,
 * was dafür eingetragen ist. So sieht man auf einen Blick, wie viel übrig ist und bei welcher Mahlzeit.
 */
export function DayArc({
  meals,
  byMeal,
  width,
  stroke,
  label,
  children,
}: PropsWithChildren<{
  meals: readonly Meal[];
  byMeal: Record<Meal, { energy: Progress }>;
  width: number;
  stroke: number;
  label: string;
}>) {
  const theme = useTheme();
  const height = dayArcHeight(width, stroke);
  const r = (width - stroke) / 2;
  const cx = width / 2;
  const cy = width / 2;
  const total = meals.reduce((s, m) => s + byMeal[m].energy.target, 0) || 1;
  // Runde Enden ragen über den Pfad hinaus, deshalb entsprechend kürzen
  const trim = (stroke / 2 + GAP / 2) / r;
  /** 0 = links, π = rechts */
  const at = (angle: number, radius = r) => [cx - radius * Math.cos(angle), cy - radius * Math.sin(angle)] as const;

  const segments = meals
    .map((meal, i) => {
      const before = meals.slice(0, i).reduce((s, m) => s + byMeal[m].energy.target, 0);
      const from = (before / total) * Math.PI;
      const to = from + (byMeal[meal].energy.target / total) * Math.PI;
      const mid = (from + to) / 2;
      const start = Math.min(from + trim, mid - 0.005);
      const end = Math.max(to - trim, mid + 0.005);
      const [x0, y0] = at(start);
      const [x1, y1] = at(end);
      return {
        meal,
        mid,
        size: (to - from) * r,
        length: (end - start) * r,
        d: `M${x0},${y0} A${r},${r} 0 0 1 ${x1},${y1}`,
      };
    })
    .filter((s) => s.size > 0);

  return (
    <View
      style={{ width, height }}
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={`${label}. ${meals
        .map((m) => `${MEAL_LABEL_DE[m]} ${Math.round(byMeal[m].energy.ratio * 100)} Prozent`)
        .join(', ')}`}>
      <Svg width={width} height={height}>
        {segments.map((s, i) => (
          <Segment
            key={s.meal}
            d={s.d}
            length={s.length}
            stroke={stroke}
            ratio={byMeal[s.meal].energy.ratio}
            delay={i * 90}
          />
        ))}
      </Svg>
      {width >= 220
        ? segments.map((s) => {
            if (s.size < 36) return null;
            const [x, y] = at(s.mid, r - stroke / 2 - 15);
            return (
              <View key={s.meal} pointerEvents="none" style={[styles.icon, { left: x - 10, top: y - 10 }]}>
                <MealIcon
                  meal={s.meal}
                  size={20}
                  color={byMeal[s.meal].energy.consumed > 0 ? theme.text : theme.textSecondary}
                />
              </View>
            );
          })
        : null}
      <View style={styles.center} pointerEvents="none">
        {children}
      </View>
    </View>
  );
}

function Segment({
  d,
  length,
  stroke,
  ratio,
  delay,
}: {
  d: string;
  length: number;
  stroke: number;
  ratio: number;
  delay: number;
}) {
  const theme = useTheme();
  const reduceMotion = useReduceMotion();
  const shown = Math.min(1, Math.max(0, ratio));
  const value = useState(() => new Animated.Value(0))[0];

  // Die Stücke füllen sich nacheinander, von der ersten Mahlzeit des Tages an
  useEffect(() => {
    if (reduceMotion) return value.setValue(shown);
    const anim = Animated.timing(value, {
      toValue: shown,
      duration: 450,
      delay,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false,
    });
    anim.start();
    return () => anim.stop();
  }, [shown, delay, reduceMotion, value]);

  const line = { d, strokeWidth: stroke, strokeLinecap: 'round' as const, fill: 'none' };
  return (
    <>
      <Path {...line} stroke={theme.track} />
      {shown > 0 ? (
        <AnimatedPath
          {...line}
          stroke={ratio > 1.05 ? theme.danger : theme.accent}
          strokeDasharray={`${length} ${length * 2 + stroke * 2}`}
          strokeDashoffset={value.interpolate({ inputRange: [0, 1], outputRange: [length, 0] })}
        />
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  icon: { position: 'absolute' },
  center: { position: 'absolute', left: 0, right: 0, bottom: 0, alignItems: 'center' },
});
