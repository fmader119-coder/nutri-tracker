import { useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, View, type ScrollViewInstance } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { ThemedText } from '@/components/themed-text';
import { formatNumber } from '@/components/ui/primitives';
import { useTheme } from '@/hooks/use-theme';

/**
 * `tick`: Abstand der Striche in px, `block`: Striche bis zur nächsten Zahl, `max`: Ende der Skala
 * (größere Mengen gehen über die Tastatur, die Skala wächst dann mit).
 */
const SCALES = {
  /** g bzw. ml: 1 Strich = 1 g */
  base: { step: 1, tick: 9, block: 10, max: 1000 },
  /** Portionen: 1 Strich = ¼ */
  serving: { step: 0.25, tick: 18, block: 4, max: 20 },
} as const;

/** Nach so langer Ruhe gilt das Wischen als beendet. */
const SETTLE_MS = 140;

/**
 * Waagrechte Skala zum Wischen: der Wert unter dem Zeiger in der Mitte ist die Menge.
 * Ergänzt ein Zahlenfeld, das für Tastatur und Vorlesehilfen da ist.
 */
export function AmountRuler({
  value,
  onChange,
  scale = 'base',
}: {
  /** aktuelle Menge; undefined (leeres Feld) lässt die Skala stehen */
  value: number | undefined;
  onChange: (value: number) => void;
  scale?: keyof typeof SCALES;
}) {
  const theme = useTheme();
  const { step, tick, block, max } = SCALES[scale];
  const blockValue = step * block;
  const ref = useRef<ScrollViewInstance>(null);
  const [width, setWidth] = useState(0);
  const [end, setEnd] = useState<number>(max);
  if (value !== undefined && value > end) setEnd(Math.min(Math.ceil(value / max) * max, max * 10));

  const last = Math.round(end / step);
  const index = value === undefined ? undefined : Math.min(last, Math.max(0, Math.round(value / step)));
  /** Strich unter dem Zeiger, zuletzt gewischt um `at`, ausgerichtet für `width` */
  const state = useRef({ index: -1, at: 0, width: 0 });
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  // Menge von außen geändert (getippt, Portion gewählt): Skala nachziehen, aber nie gegen den Finger arbeiten
  useEffect(() => {
    const s = state.current;
    if (!width || index === undefined) return;
    if (s.width === width && (s.index === index || Date.now() - s.at < SETTLE_MS)) return;
    s.width = width;
    s.index = index;
    ref.current?.scrollTo({ x: index * tick, animated: false });
  }, [width, index, tick]);
  useEffect(() => () => clearTimeout(timer.current), []);

  const onScroll = (x: number) => {
    const s = state.current;
    if (!s.width) return;
    const i = Math.min(last, Math.max(0, Math.round(x / tick)));
    // Am Ende genau auf den Strich setzen
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      if (Math.abs(x - i * tick) > 1) ref.current?.scrollTo({ x: i * tick, animated: true });
    }, SETTLE_MS);
    if (i === s.index) return;
    s.index = i;
    s.at = Date.now();
    onChange(i * step);
  };

  const blocks = Math.ceil(last / block);
  const ticks = Array.from({ length: block }, (_, i) => {
    const height = i === 0 ? 24 : i * 2 === block ? 17 : 11;
    return `M${i * tick + 1} 0v${height}`;
  }).join('');

  return (
    <View aria-hidden style={styles.wrap} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      <ScrollView
        ref={ref}
        horizontal
        tabIndex={-1}
        showsHorizontalScrollIndicator={false}
        keyboardDismissMode="on-drag"
        scrollEventThrottle={16}
        onScroll={(e) => onScroll(e.nativeEvent.contentOffset.x)}
        contentContainerStyle={{ paddingHorizontal: width / 2 }}>
        {Array.from({ length: blocks + 1 }, (_, i) => (
          <View key={i} style={{ width: i < blocks ? block * tick : 0 }}>
            <Svg width={i < blocks ? block * tick : 2} height={24} style={styles.ticks}>
              <Path d={i < blocks ? ticks : 'M1 0v24'} stroke={theme.textSecondary} strokeWidth={1.5} opacity={0.7} />
            </Svg>
            <ThemedText type="footnote" themeColor="textSecondary" numberOfLines={1} style={styles.label}>
              {formatNumber(i * blockValue)}
            </ThemedText>
          </View>
        ))}
      </ScrollView>
      <View style={[styles.pointer, { backgroundColor: theme.accentText }]} />
    </View>
  );
}

const LABEL_WIDTH = 60;

const styles = StyleSheet.create({
  wrap: { height: 52, overflow: 'hidden' },
  ticks: { marginTop: 6, marginLeft: -1 },
  label: {
    position: 'absolute',
    top: 33,
    left: -LABEL_WIDTH / 2,
    width: LABEL_WIDTH,
    textAlign: 'center',
    fontVariant: ['tabular-nums'],
  },
  pointer: {
    position: 'absolute',
    pointerEvents: 'none',
    top: 0,
    left: '50%',
    marginLeft: -1.5,
    width: 3,
    height: 33,
    borderRadius: 1.5,
  },
});
