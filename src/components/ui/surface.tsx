import { useId, type PropsWithChildren } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

const useSvgId = (name: string) => `${name}${useId().replace(/[^a-zA-Z0-9]/g, '')}`;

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
  hero: {
    borderRadius: 28,
    borderWidth: 1,
    borderCurve: 'continuous',
    overflow: 'hidden',
    boxShadow: '0 12px 32px rgba(10,16,32,0.18)',
  },
  heroContent: { padding: 20, gap: Spacing.three },
});
