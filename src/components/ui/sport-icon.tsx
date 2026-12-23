import { StyleSheet, View } from 'react-native';
import Svg, { Circle, Path, Rect } from 'react-native-svg';

import type { Sport } from '@/domain/training';
import { useTheme } from '@/hooks/use-theme';

/** Sportarten als Strichsymbole, gleiche Strichstärke wie die Mahlzeiten: Karabiner, Fels, Hantel, Schuh, Rad, Berge, Blitz. */
export function SportIcon({ sport, color, size = 24 }: { sport: Sport; color: string; size?: number }) {
  const line = {
    stroke: color,
    strokeWidth: 1.8,
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
    fill: 'none',
  } as const;
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" aria-hidden>
      {sport === 'climbing' ? (
        <>
          <Path {...line} d="M16.5 9.5V8A4.5 4.5 0 0 0 12 3.5 4.5 4.5 0 0 0 7.5 8v8a4.5 4.5 0 0 0 9 0v-.5" />
          <Path {...line} d="M16.5 15.5 14.6 9.8" />
        </>
      ) : sport === 'bouldering' ? (
        <>
          <Path {...line} d="M3.5 18.5 6 10l5-5 6 2.5 3.5 6-1.5 5z" />
          <Path {...line} d="m11 5 1.5 6.5L6 10M12.5 11.5l8 2M12.5 11.5 10.5 18.5" />
        </>
      ) : sport === 'strength' ? (
        <>
          <Rect {...line} x={5} y={6.5} width={3.4} height={11} rx={1.4} />
          <Rect {...line} x={15.6} y={6.5} width={3.4} height={11} rx={1.4} />
          <Path {...line} d="M8.4 12h7.2M2.5 10v4M21.5 10v4" />
        </>
      ) : sport === 'running' ? (
        <>
          <Path
            {...line}
            d="M3 7.5v8A2 2 0 0 0 5 17.5h14.5a1.5 1.5 0 0 0 1.5-1.5c0-2-1.6-2.8-3.6-3.3L14 11.4 10.3 6.5 8 8.2C6.5 9.2 4.3 9 3 7.5z"
          />
          <Path {...line} d="m11 11.5 1.6-1.3M3 14.5h18" />
        </>
      ) : sport === 'cycling' ? (
        <>
          <Circle {...line} cx={6} cy={15.5} r={3.6} />
          <Circle {...line} cx={18} cy={15.5} r={3.6} />
          <Path {...line} d="M6 15.5 9 9h6l3 6.5M9 9l3 6.5L15 9M12 15.5H6M7.5 7h2.5M15 9l-.7-2.5H16.5" />
        </>
      ) : sport === 'hiking' ? (
        <Path {...line} d="m2.5 18.5 6.5-11 4 6.5 2-3 6.5 7.5zM7 11l2 1.5 2-1.5" />
      ) : (
        <Path {...line} d="M13 3 5.5 13.5H11L10 21l8-11h-5.5z" />
      )}
    </Svg>
  );
}

/** Symbol auf rundem Grund für Listenzeilen. */
export function SportBadge({ sport }: { sport: Sport }) {
  const theme = useTheme();
  return (
    <View style={[styles.badge, { backgroundColor: theme.fill }]}>
      <SportIcon sport={sport} color={theme.text} />
    </View>
  );
}

const styles = StyleSheet.create({
  badge: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
});
