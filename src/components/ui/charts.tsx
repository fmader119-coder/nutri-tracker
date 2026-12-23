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
  /** null = keine Daten (Lücke statt Null) */
  value: number | null;
  /** Zielwert als Strich über dem Balken */
  target?: number | null;
  /** Ausführlicher Text für Tooltip und Screenreader */
  detail: string;
}

/** Säulen über die Zeit (z. B. Trainingslast pro Woche). Antippen/Hover zeigt den Wert. */
export function BarChart({
  data,
  height = 140,
  allLabels,
}: {
  data: BarDatum[];
  height?: number;
  /** jede Säule beschriften statt nur die erste und letzte */
  allLabels?: boolean;
}) {
  const theme = useTheme();
  const [width, onLayout] = useWidth();
  const [active, setActive] = useState<number | null>(null);
  const max = Math.max(1, ...data.map((d) => Math.max(d.value ?? 0, d.target ?? 0)));
  const plotH = height - AXIS_H;
  const slot = data.length ? width / data.length : 0;
  const barW = Math.min(24, Math.max(2, slot - Math.min(4, slot / 3)));
  // Ohne Auswahl: der letzte Balken mit Daten
  const last = data.findLastIndex((d) => d.value != null);
  const shown = active != null && active < data.length ? active : last < 0 ? data.length - 1 : last;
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
              const value = d.value ?? 0;
              const h = value > 0 ? Math.max(2, (value / max) * (plotH - 6)) : 0;
              const x = i * slot + (slot - barW) / 2;
              return (
                <Path
                  key={d.key}
                  d={barPath(x, plotH - h, barW, h)}
                  fill={theme.chart}
                  opacity={active == null || shown === i ? 1 : 0.45}
                />
              );
            })}
            {data.map((d, i) => {
              if (!d.target) return null;
              const y = plotH - (d.target / max) * (plotH - 6);
              const half = Math.min(slot, barW + 6) / 2;
              const mid = i * slot + slot / 2;
              return (
                <Line
                  key={d.key}
                  x1={mid - half}
                  x2={mid + half}
                  y1={y}
                  y2={y}
                  stroke={theme.text}
                  strokeOpacity={0.75}
                  strokeWidth={2}
                />
              );
            })}
          </Svg>
        ) : null}
        <View style={[styles.axisRow, { top: plotH + 3 }]} pointerEvents="none">
          {(allLabels ? data : [data[0], data.at(-1)]).map((d, i) => (
            <ThemedText
              key={i}
              type="footnote"
              themeColor="textSecondary"
              numberOfLines={1}
              style={allLabels ? styles.slotLabel : null}>
              {d?.label}
            </ThemedText>
          ))}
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
  step = 10,
  dots,
}: {
  points: [number, number][];
  height?: number;
  /** Achse auf Vielfache davon runden */
  step?: number;
  /** Einzelwerte markieren und Achse beschriften (für wenige Messungen) */
  dots?: boolean;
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
  const lo = Math.floor((Math.min(...ys) - step / 2) / step) * step;
  const hi = Math.ceil((Math.max(...ys) + step / 2) / step) * step;
  const plotH = height - AXIS_H;
  // Mit Punkten: Platz für den Rand der Marken und rechts für die Achsenwerte
  const padL = dots ? 5 : 0;
  const plotW = width - padL - (dots ? 48 : 0);
  const sx = (x: number) => padL + ((x - x0) / Math.max(1, x1 - x0)) * plotW;
  const sy = (y: number) => plotH - ((y - lo) / Math.max(1, hi - lo)) * (plotH - 4) - 2;
  const d = points.map((p, i) => `${i ? 'L' : 'M'}${sx(p[0]).toFixed(1)},${sy(p[1]).toFixed(1)}`).join(' ');
  const pick = (px: number) => {
    const target = x0 + ((px - padL) / Math.max(1, plotW)) * (x1 - x0);
    let best = 0;
    for (let i = 1; i < points.length; i++) {
      if (Math.abs(points[i][0] - target) < Math.abs(points[best][0] - target)) best = i;
    }
    setActive(best);
  };
  const a = active != null ? points[active] : null;
  const text = a ?? (dots ? points[points.length - 1] : null);

  return (
    <View style={{ gap: 6 }}>
      <ThemedText type="footnote" themeColor="textSecondary" style={styles.tabular}>
        {text ? `${formatX(text[0])} · ${formatY(text[1])}` : `${formatY(lo)} – ${formatY(hi)}`}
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
              <Line key={g} x1={0} x2={padL + plotW} y1={sy(g)} y2={sy(g)} stroke={theme.separator} strokeWidth={1} />
            ))}
            <Path d={d} stroke={theme.chart} strokeWidth={2} fill="none" strokeLinejoin="round" strokeLinecap="round" />
            {dots && points.length <= 45
              ? points.map((p) => <Circle key={p[0]} cx={sx(p[0])} cy={sy(p[1])} r={3.5} fill={theme.chart} />)
              : null}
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
        {dots && width > 0
          ? [lo, (lo + hi) / 2, hi].map((g) => (
              <View key={g} pointerEvents="none" style={[styles.yLabel, { top: Math.max(-4, sy(g) - 9) }]}>
                <ThemedText type="footnote" themeColor="textSecondary" style={styles.tabular}>
                  {formatY(g)}
                </ThemedText>
              </View>
            ))
          : null}
        <View style={[styles.axisRow, { top: plotH + 3, right: dots ? 48 : 0 }]} pointerEvents="none">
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
  slotLabel: { flex: 1, textAlign: 'center' },
  yLabel: { position: 'absolute', right: 0 },
  zoneRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  zoneName: { width: 104 },
  zoneTrack: { flex: 1, height: 12, justifyContent: 'center' },
  zoneValue: { width: 92, textAlign: 'right' },
});
