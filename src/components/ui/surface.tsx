import { useId, type PropsWithChildren } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Defs, LinearGradient, RadialGradient, Rect, Stop } from 'react-native-svg';

import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

const useSvgId = (name: string) => `${name}${useId().replace(/[^a-zA-Z0-9]/g, '')}`;

/** Weicher Lichtschein hinter dem Seitenkopf; gibt der Fläche Tiefe, ohne den Inhalt zu stören. */
export function Glow() {
  const theme = useTheme();
  const id = useSvgId('glow');
  return (
    <View pointerEvents="none" style={styles.glow}>
      <Svg width="100%" height="100%">
        <Defs>
          <RadialGradient id={id} cx="22%" cy="0%" rx="95%" ry="100%">
            <Stop offset="0" stopColor={theme.glow} stopOpacity={0.55} />
            <Stop offset="1" stopColor={theme.glow} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Rect width="100%" height="100%" fill={`url(#${id})`} />
      </Svg>
    </View>
  );
}

/** Große Übersichtskarte mit Farbverlauf (Tag bzw. Mahlzeit). */
export function HeroCard({ children, style }: PropsWithChildren<{ style?: StyleProp<ViewStyle> }>) {
  const theme = useTheme();
  const id = useSvgId('hero');
  return (
    <View style={[styles.hero, { backgroundColor: theme.heroTo, borderColor: theme.cardBorder }]}>
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        <Svg width="100%" height="100%">
          <Defs>
            <LinearGradient id={id} x1="0" y1="0" x2="1" y2="1">
              <Stop offset="0" stopColor={theme.heroFrom} />
              <Stop offset="1" stopColor={theme.heroTo} />
            </LinearGradient>
          </Defs>
          <Rect width="100%" height="100%" fill={`url(#${id})`} />
        </Svg>
      </View>
      <View style={[styles.heroContent, style]}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  glow: { position: 'absolute', top: 0, left: 0, right: 0, height: 380 },
  hero: {
    borderRadius: 28,
    borderWidth: 1,
    borderCurve: 'continuous',
    overflow: 'hidden',
    boxShadow: '0 12px 32px rgba(10,16,32,0.18)',
  },
  heroContent: { padding: 20, gap: Spacing.three },
});
