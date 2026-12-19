/**
 * Schlichte Diagramme (react-native-svg), nach denselben Regeln überall:
 * eine Datenfarbe (`chart`, geprüft für hell und dunkel), dünne Marken, 4 px gerundete
 * Datenenden auf einer gemeinsamen Grundlinie, zurückhaltende Achsen, Wert beim Antippen/Hovern.
 */
import { useState } from 'react';
import { StyleSheet, View, type GestureResponderEvent, type LayoutChangeEvent } from 'react-native';
import Svg, { Circle, Line, Path, Rect } from 'react-native-svg';

import { ThemedText } from '@/components/themed-text';
import { useTheme } from '@/hooks/use-theme';

const AXIS_H = 18;

function useWidth() {
  const [width, setWidth] = useState(0);
  return [width, (e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width)] as const;
}

/** Pfad für einen Balken mit 4 px gerundetem oberem Ende und eckiger Basis. */
function barPath(x: number, y: number, w: number, h: number) {
  const r = Math.min(4, w / 2, h);
  return `M${x},${y + h} V${y + r} Q${x},${y} ${x + r},${y} H${x + w - r} Q${x + w},${y} ${x + w},${y + r} V${y + h} Z`;
}

export interface BarDatum {
  key: string;
  /** Kurzer Achsentext, z. B. „KW 50“ */
  label: string;
  value: number;
  /** Ausführlicher Text für Tooltip und Screenreader */
  detail: string;
}

/** Säulen über die Zeit (z. B. Trainingslast pro Woche). Antippen/Hover zeigt den Wert. */
export function BarChart({ data, height = 140 }: { data: BarDatum[]; height?: number }) {
  const theme = useTheme();
  const [width, onLayout] = useWidth();
  const [active, setActive] = useState<number | null>(null);
  const max = Math.max(1, ...data.map((d) => d.value));
  const plotH = height - AXIS_H;
  const slot = data.length ? width / data.length : 0;
  const barW = Math.min(24, Math.max(4, slot - 4));
  const shown = active ?? data.length - 1;
  const pick = (x: number) => setActive(Math.max(0, Math.min(data.length - 1, Math.floor(x / slot))));

  return (
    <View style={{ gap: 6 }}>
      <ThemedText type="footnote" themeColor="textSecondary" style={styles.tabular} numberOfLines={1}>
        {data[shown] ? data[shown].detail : ' '}
      </ThemedText>
      <View
        onLayout={onLayout}
        style={{ height }}
        onStartShouldSetResponder={() => true}
        onResponderGrant={(e: GestureResponderEvent) => pick(e.nativeEvent.locationX)}
        onResponderMove={(e: GestureResponderEvent) => pick(e.nativeEvent.locationX)}
        // Maus auf dem Web
        {...({
          onPointerMove: (e: { nativeEvent: { offsetX?: number; locationX?: number } }) =>
            pick(e.nativeEvent.offsetX ?? e.nativeEvent.locationX ?? 0),
          onPointerLeave: () => setActive(null),
        } as object)}
        accessible
        accessibilityRole="image"
        accessibilityLabel={data.map((d) => d.detail).join('; ')}>
        {width > 0 ? (
          <Svg width={width} height={height}>
            <Line x1={0} x2={width} y1={plotH} y2={plotH} stroke={theme.separator} strokeWidth={1} />
            {data.map((d, i) => {
              const h = d.value > 0 ? Math.max(2, (d.value / max) * (plotH - 6)) : 0;
              const x = i * slot + (slot - barW) / 2;
              return (
                <Path
                  key={d.key}
                  d={barPath(x, plotH - h, barW, h)}
                  fill={theme.chart}
                  opacity={shown === i ? 1 : 0.55}
                />
              );
            })}
          </Svg>
        ) : null}
        <View style={[styles.axisRow, { top: plotH + 3 }]} pointerEvents="none">
          <ThemedText type="footnote" themeColor="textSecondary">
            {data[0]?.label}
          </ThemedText>
          <ThemedText type="footnote" themeColor="textSecondary">
            {data.at(-1)?.label}
          </ThemedText>
        </View>
      </View>
    </View>
  );
}

/** Linie (z. B. Herzfrequenz über die Zeit) mit Fadenkreuz beim Antippen/Hovern. */
export function LineChart({
  points,
  height = 160,
  formatX,
  formatY,
}: {
  points: [number, number][];
  height?: number;
  formatX: (x: number) => string;
  formatY: (y: number) => string;
}) {
  const theme = useTheme();
  const [width, onLayout] = useWidth();
  const [active, setActive] = useState<number | null>(null);
  if (points.length < 2) return null;
  const xs = points.map((p) => p[0]);
  const ys = points.map((p) => p[1]);
  const [x0, x1] = [xs[0], xs[xs.length - 1]];
  const lo = Math.floor((Math.min(...ys) - 5) / 10) * 10;
  const hi = Math.ceil((Math.max(...ys) + 5) / 10) * 10;
  const plotH = height - AXIS_H;
  const sx = (x: number) => ((x - x0) / Math.max(1, x1 - x0)) * width;
  const sy = (y: number) => plotH - ((y - lo) / Math.max(1, hi - lo)) * (plotH - 4) - 2;
  const d = points.map((p, i) => `${i ? 'L' : 'M'}${sx(p[0]).toFixed(1)},${sy(p[1]).toFixed(1)}`).join(' ');
  const pick = (px: number) => {
    const target = x0 + (px / Math.max(1, width)) * (x1 - x0);
    let best = 0;
    for (let i = 1; i < points.length; i++) {
      if (Math.abs(points[i][0] - target) < Math.abs(points[best][0] - target)) best = i;
    }
    setActive(best);
  };
  const a = active != null ? points[active] : null;

  return (
    <View style={{ gap: 6 }}>
      <ThemedText type="footnote" themeColor="textSecondary" style={styles.tabular}>
        {a ? `${formatX(a[0])} · ${formatY(a[1])}` : `${formatY(lo)} – ${formatY(hi)}`}
      </ThemedText>
      <View
        onLayout={onLayout}
        style={{ height }}
        onStartShouldSetResponder={() => true}
        onResponderGrant={(e: GestureResponderEvent) => pick(e.nativeEvent.locationX)}
        onResponderMove={(e: GestureResponderEvent) => pick(e.nativeEvent.locationX)}
        onResponderRelease={() => setActive(null)}
        {...({
          onPointerMove: (e: { nativeEvent: { offsetX?: number; locationX?: number } }) =>
            pick(e.nativeEvent.offsetX ?? e.nativeEvent.locationX ?? 0),
          onPointerLeave: () => setActive(null),
        } as object)}
        accessible
        accessibilityRole="image"
        accessibilityLabel={`Verlauf von ${formatY(Math.min(...ys))} bis ${formatY(Math.max(...ys))}`}>
        {width > 0 ? (
          <Svg width={width} height={height}>
            {[lo, (lo + hi) / 2, hi].map((g) => (
              <Line key={g} x1={0} x2={width} y1={sy(g)} y2={sy(g)} stroke={theme.separator} strokeWidth={1} />
            ))}
            <Path d={d} stroke={theme.chart} strokeWidth={2} fill="none" strokeLinejoin="round" strokeLinecap="round" />
            {a ? (
              <>
                <Line x1={sx(a[0])} x2={sx(a[0])} y1={0} y2={plotH} stroke={theme.textSecondary} strokeWidth={1} />
                <Circle
                  cx={sx(a[0])}
                  cy={sy(a[1])}
                  r={5}
                  fill={theme.chart}
                  stroke={theme.backgroundElement}
                  strokeWidth={2}
                />
              </>
            ) : null}
          </Svg>
        ) : null}
        <View style={[styles.axisRow, { top: plotH + 3 }]} pointerEvents="none">
          <ThemedText type="footnote" themeColor="textSecondary">
            {formatX(x0)}
          </ThemedText>
          <ThemedText type="footnote" themeColor="textSecondary">
            {formatX(x1)}
          </ThemedText>
        </View>
      </View>
    </View>
  );
}

/** Zeit in Herzfrequenzzonen: waagerechte Balken, jeder direkt beschriftet. */
export function ZoneBars({ zones }: { zones: number[] }) {
  const theme = useTheme();
  const [width, onLayout] = useWidth();
  const total = zones.reduce((s, z) => s + z, 0) || 1;
  const max = Math.max(1, ...zones);
  const names = ['locker', 'Grundlage', 'Tempo', 'Schwelle', 'Maximal'];
  return (
    <View style={{ gap: 8 }}>
      {zones.map((sec, i) => {
        const w = (sec / max) * width;
        return (
          <View
            key={i}
            style={styles.zoneRow}
            accessible
            accessibilityLabel={`Zone ${i + 1} ${names[i]}: ${Math.round(sec / 60)} Minuten`}>
            <ThemedText type="footnote" themeColor="textSecondary" style={styles.zoneName}>
              Z{i + 1} {names[i]}
            </ThemedText>
            <View style={styles.zoneTrack} onLayout={onLayout}>
              {width > 0 && sec > 0 ? (
                <Svg width={Math.max(3, w)} height={12}>
                  <Rect x={0} y={0} width={Math.max(3, w)} height={12} rx={4} fill={theme.chart} />
                </Svg>
              ) : null}
            </View>
            <ThemedText type="footnote" style={[styles.zoneValue, styles.tabular]}>
              {Math.round(sec / 60)} min · {Math.round((sec / total) * 100)} %
            </ThemedText>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  tabular: { fontVariant: ['tabular-nums'] },
  axisRow: { position: 'absolute', left: 0, right: 0, flexDirection: 'row', justifyContent: 'space-between' },
  zoneRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  zoneName: { width: 104 },
  zoneTrack: { flex: 1, height: 12, justifyContent: 'center' },
  zoneValue: { width: 92, textAlign: 'right' },
});
