import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { NavButton } from '@/components/ui/nav-button';
import type { ThemeColor } from '@/constants/theme';
import {
  addDays,
  formatLongDate,
  formatMonth,
  ISO_WEEKDAYS,
  isoWeekday,
  monthStart,
  monthWeeks,
  todayKey,
  WEEKDAY_SHORT_DE,
  type DateKey,
} from '@/domain/dates';
import { phaseForDate, type PhaseColor, type TrainingPhase } from '@/domain/phases';
import { useTheme } from '@/hooks/use-theme';

export const PHASE_THEME: Record<PhaseColor, ThemeColor> = {
  blue: 'phaseBlue',
  amber: 'phaseAmber',
  violet: 'phaseViolet',
  green: 'phaseGreen',
};

/**
 * Monatsansicht (Mo–So). Farbige Bänder zeigen die Trainingsphasen, Punkte die Einheiten des Tages (gefüllt = geloggt).
 * Blättern ändert nur den sichtbaren Monat, nicht den gewählten Tag.
 */
export function MonthCalendar({
  value,
  onChange,
  phases = [],
  marks,
}: {
  value: DateKey;
  onChange: (date: DateKey) => void;
  phases?: readonly TrainingPhase[];
  marks?: (date: DateKey) => { done: number; open: number };
}) {
  const theme = useTheme();
  const today = todayKey();
  const [view, setView] = useState({ forValue: value, month: monthStart(value) });
  // Neuer Tag gewählt (auch von außen): dessen Monat zeigen
  const month = view.forValue === value ? view.month : monthStart(value);
  const page = (offset: number) => setView({ forValue: value, month: monthStart(month, offset) });

  return (
    <View style={styles.wrap}>
      <View style={styles.head}>
        <ThemedText type="headline" style={styles.month} accessibilityRole="header">
          {formatMonth(month)}
        </ThemedText>
        <NavButton label="‹" onPress={() => page(-1)} a11y="Vorheriger Monat" />
        <NavButton label="›" onPress={() => page(1)} a11y="Nächster Monat" />
      </View>
      <View style={styles.row}>
        {ISO_WEEKDAYS.map((d) => (
          <ThemedText key={d} type="footnote" themeColor="textSecondary" style={styles.weekday}>
            {WEEKDAY_SHORT_DE[d]}
          </ThemedText>
        ))}
      </View>
      {monthWeeks(month).map((week) => (
        <View key={week[0]} style={styles.row}>
          {week.map((date) => {
            const phase = phaseForDate(phases, date);
            const { done, open } = marks?.(date) ?? { done: 0, open: 0 };
            const selected = date === value;
            const outside = monthStart(date) !== month;
            const first = phase && (date === phase.startDate || isoWeekday(date) === 1);
            const last = phase && (date === phase.endDate || isoWeekday(addDays(date, 1)) === 1);
            return (
              <Pressable
                key={date}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                accessibilityLabel={[
                  formatLongDate(date),
                  date === today ? 'heute' : null,
                  phase ? `Phase ${phase.name}` : null,
                  done ? `${done} geloggt` : null,
                  open ? `${open} geplant` : null,
                ]
                  .filter(Boolean)
                  .join(', ')}
                onPress={() => onChange(date)}
                style={({ pressed }) => [styles.cell, { opacity: pressed ? 0.6 : outside ? 0.45 : 1 }]}>
                <View
                  style={[
                    styles.number,
                    selected
                      ? { backgroundColor: theme.accent, borderColor: theme.accent }
                      : { borderColor: date === today ? theme.accentText : 'transparent' },
                  ]}>
                  <ThemedText
                    type={selected || date === today ? 'smallBold' : 'small'}
                    style={[styles.tabular, { color: selected ? theme.onAccent : theme.text }]}>
                    {Number(date.slice(8))}
                  </ThemedText>
                </View>
                <View
                  style={[
                    styles.band,
                    phase ? { backgroundColor: theme[PHASE_THEME[phase.color]] } : null,
                    first ? styles.bandStart : null,
                    last ? styles.bandEnd : null,
                  ]}
                />
                <View style={styles.dots}>
                  {Array.from({ length: Math.min(done + open, 3) }, (_, i) => (
                    <View
                      key={i}
                      style={[
                        styles.dot,
                        i < done
                          ? { backgroundColor: theme.accentText, borderColor: theme.accentText }
                          : { borderColor: theme.textSecondary },
                      ]}
                    />
                  ))}
                </View>
              </Pressable>
            );
          })}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 2 },
  tabular: { fontVariant: ['tabular-nums'] },
  head: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 4 },
  month: { flex: 1, paddingLeft: 4 },
  row: { flexDirection: 'row' },
  weekday: { flex: 1, textAlign: 'center' },
  cell: { flex: 1, alignItems: 'center', paddingTop: 3, gap: 3 },
  number: { width: 32, height: 32, borderRadius: 16, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  band: { height: 4, alignSelf: 'stretch' },
  bandStart: { marginLeft: 5, borderTopLeftRadius: 2, borderBottomLeftRadius: 2 },
  bandEnd: { marginRight: 5, borderTopRightRadius: 2, borderBottomRightRadius: 2 },
  dots: { flexDirection: 'row', gap: 2, height: 7 },
  dot: { width: 6, height: 6, borderRadius: 3, borderWidth: 1 },
});
