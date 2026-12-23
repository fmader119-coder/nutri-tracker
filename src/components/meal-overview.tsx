import { StyleSheet, useWindowDimensions, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { DayArc } from '@/components/ui/day-arc';
import { MealIcon } from '@/components/ui/meal-icon';
import { Card, formatNumber, ProgressBar } from '@/components/ui/primitives';
import { Ring } from '@/components/ui/ring';
import { Fonts, Spacing } from '@/constants/theme';
import { MEAL_LABEL_DE, type DaySummary, type Meal, type MealProgress, type Progress } from '@/domain/diary';
import { useTheme } from '@/hooks/use-theme';

export const MACROS = [
  { key: 'carbs', label: 'Kohlenhydrate', short: 'Kohlenh.', letter: 'K' },
  { key: 'protein', label: 'Eiweiß', short: 'Eiweiß', letter: 'E' },
  { key: 'fat', label: 'Fett', short: 'Fett', letter: 'F' },
] as const;

/** Wie dicht die Startseite gepackt wird, damit alles ohne Scrollen Platz hat. */
export type Density = 'roomy' | 'compact' | 'tight';

/** Auf sehr schmalen Bildschirmen ist neben den Makros kein Platz für lange Namen und Zielwerte. */
const useNarrow = () => useWindowDimensions().width < 350;

/** „ / 150 g“; ohne Ziel (z. B. fehlendes Körpergewicht) nur „ g“ */
const ofTarget = (p: Progress) => (p.target > 0 ? ` / ${round(p.target)} g` : ' g');
const round = (n: number) => formatNumber(Math.round(n));

/** Übersicht einer Mahlzeit: Bogen (kcal) und die drei Makros. */
export function EnergyHero({ progress }: { progress: MealProgress }) {
  const { energy } = progress;
  const rest = Math.round(energy.target - energy.consumed);
  const over = rest < 0;
  return (
    <Card style={styles.hero}>
      <View style={styles.heroRow}>
        <Ring
          ratio={energy.ratio}
          size={148}
          stroke={13}
          sweep={0.75}
          label={`${round(energy.consumed)} von ${round(energy.target)} Kilokalorien gegessen`}>
          <ThemedText style={styles.big}>{round(Math.abs(rest))}</ThemedText>
          <ThemedText type="footnote" themeColor={over ? 'danger' : 'textSecondary'}>
            {over ? 'kcal zu viel' : 'kcal übrig'}
          </ThemedText>
        </Ring>
        <View style={styles.heroMacros}>
          {MACROS.map((m) => (
            <MacroLine key={m.key} label={m.short} color={m.key} p={progress[m.key]} />
          ))}
        </View>
      </View>
      <View style={styles.heroFoot}>
        <Fact label="Gegessen" value={`${round(energy.consumed)} kcal`} />
        <Fact label="Ziel" value={`${round(energy.target)} kcal`} />
        <Fact label="Erreicht" value={`${round(energy.ratio * 100)} %`} />
      </View>
    </Card>
  );
}

/** Tagesübersicht der Startseite: Tagesbogen, darunter die drei Makros. Steht frei auf dem Grund, ohne Karte. */
export function DayHero({
  meals,
  summary,
  trainingKcal,
  trainingOpen,
  arcWidth,
}: {
  meals: readonly Meal[];
  summary: DaySummary;
  trainingKcal: number;
  trainingOpen: boolean;
  arcWidth: number;
}) {
  const { energy } = summary;
  const rest = Math.round(energy.target - energy.consumed);
  const over = rest < 0;
  const small = arcWidth < 220;
  const narrow = useNarrow();
  return (
    <View style={[styles.dayHero, small ? styles.dayHeroTight : null]}>
      <DayArc
        meals={meals}
        byMeal={summary.byMeal}
        width={arcWidth}
        stroke={small ? 10 : 14}
        label={`${round(energy.consumed)} von ${round(energy.target)} Kilokalorien gegessen`}>
        <ThemedText
          style={[styles.dayBig, arcWidth < 265 ? styles.dayBigCompact : null, small ? styles.dayBigTight : null]}>
          {round(Math.abs(rest))}
        </ThemedText>
        <ThemedText type={small ? 'footnote' : 'small'} themeColor={over ? 'danger' : 'textSecondary'}>
          {over ? 'kcal zu viel' : 'kcal übrig'}
        </ThemedText>
      </DayArc>
      <ThemedText type="footnote" themeColor="textSecondary" style={styles.tabular} numberOfLines={1}>
        <ThemedText type="footnote" style={styles.strong}>
          {round(energy.consumed)}
        </ThemedText>
        {` von ${round(energy.target)} kcal`}
        {trainingKcal > 0
          ? ` · inkl. ${round(trainingKcal)} fürs Training`
          : trainingOpen
            ? ' · Training noch offen'
            : ''}
      </ThemedText>
      <View style={styles.dayMacros}>
        {MACROS.map((m) => (
          <View key={m.key} style={styles.dayMacro}>
            <ThemedText type="footnote" themeColor="textSecondary" numberOfLines={1}>
              {narrow ? m.short : m.label}
            </ThemedText>
            <ThemedText type="footnote" themeColor="textSecondary" style={styles.tabular} numberOfLines={1}>
              <ThemedText type="smallBold">{round(summary[m.key].consumed)}</ThemedText>
              {ofTarget(summary[m.key])}
            </ThemedText>
            <ProgressBar ratio={summary[m.key].ratio} color={m.key} height={5} />
          </View>
        ))}
      </View>
    </View>
  );
}

function MacroLine({ label, color, p }: { label: string; color: 'protein' | 'carbs' | 'fat'; p: Progress }) {
  return (
    <View style={styles.macroLine}>
      <View style={styles.macroText}>
        <ThemedText type="footnote" themeColor="textSecondary" numberOfLines={1}>
          {label}
        </ThemedText>
        <ThemedText type="footnote" themeColor="textSecondary" style={styles.tabular}>
          <ThemedText type="footnote" style={styles.strong}>
            {round(p.consumed)}
          </ThemedText>
          {ofTarget(p)}
        </ThemedText>
      </View>
      <ProgressBar ratio={p.ratio} color={color} height={7} />
    </View>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.fact}>
      <ThemedText type="smallBold" style={styles.tabular}>
        {value}
      </ThemedText>
      <ThemedText type="footnote" themeColor="textSecondary">
        {label}
      </ThemedText>
    </View>
  );
}

/** Kompakte Zeile für die Startseite: Ring mit Symbol, kcal und die drei Makros. Keine Produkte. */
export function MealSummary({
  meal,
  progress,
  count,
  density,
}: {
  meal: Meal;
  progress: MealProgress;
  count: number;
  density: Density;
}) {
  const compact = density !== 'roomy';
  const tight = density === 'tight';
  const theme = useTheme();
  const narrow = useNarrow();
  const { energy } = progress;
  return (
    <View style={styles.meal}>
      <Ring
        ratio={energy.ratio}
        size={tight ? 42 : compact ? 48 : 58}
        stroke={compact ? 5 : 6}
        label={`${MEAL_LABEL_DE[meal]}: ${round(energy.consumed)} von ${round(energy.target)} Kilokalorien`}>
        <MealIcon meal={meal} color={count ? theme.accentText : theme.textSecondary} />
      </Ring>
      <View style={[styles.mealBody, compact ? styles.mealBodyCompact : null, tight ? styles.mealBodyTight : null]}>
        <View style={styles.mealHead}>
          <ThemedText type="headline" style={styles.flex} numberOfLines={1}>
            {MEAL_LABEL_DE[meal]}
          </ThemedText>
          <ThemedText type="footnote" themeColor="textSecondary" style={styles.tabular}>
            <ThemedText style={styles.mealKcal}>{round(energy.consumed)}</ThemedText>
            {` / ${round(energy.target)} kcal`}
          </ThemedText>
        </View>
        {count ? (
          <View style={styles.mealMacros}>
            {MACROS.map((m) => (
              <View key={m.key} style={styles.mealMacro}>
                <View style={styles.miniBar}>
                  <ProgressBar ratio={progress[m.key].ratio} color={m.key} height={5} />
                </View>
                <ThemedText style={[styles.tiny, { color: theme.textSecondary }]} numberOfLines={1}>
                  {compact ? `${m.letter} ` : ''}
                  <ThemedText style={styles.tinyStrong}>{round(progress[m.key].consumed)}</ThemedText>
                  {narrow ? ' g' : ofTarget(progress[m.key])}
                </ThemedText>
                {compact ? null : (
                  <ThemedText style={[styles.tiny, { color: theme.textSecondary }]} numberOfLines={1}>
                    {m.short}
                  </ThemedText>
                )}
              </View>
            ))}
          </View>
        ) : (
          <ThemedText type="footnote" themeColor="textSecondary" numberOfLines={1}>
            Noch nichts eingetragen
          </ThemedText>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  tabular: { fontVariant: ['tabular-nums'] },
  strong: { fontWeight: 700 },
  heroRow: { flexDirection: 'row', alignItems: 'center', gap: 18 },
  big: { fontFamily: Fonts.rounded, fontSize: 38, lineHeight: 42, fontWeight: 700, letterSpacing: -0.5 },
  hero: { padding: 20, gap: Spacing.three },
  dayHero: { alignItems: 'center', gap: 6 },
  dayHeroTight: { gap: 3 },
  dayBig: { fontFamily: Fonts.rounded, fontSize: 52, lineHeight: 54, fontWeight: 700, letterSpacing: -1 },
  dayBigCompact: { fontSize: 42, lineHeight: 44 },
  dayBigTight: { fontSize: 30, lineHeight: 32 },
  dayMacros: { flexDirection: 'row', gap: 14, alignSelf: 'stretch', paddingHorizontal: 4 },
  dayMacro: { flex: 1, minWidth: 0, gap: 2 },
  heroMacros: { flex: 1, minWidth: 0, gap: 14 },
  macroLine: { gap: 6 },
  macroText: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', columnGap: 6 },
  heroFoot: { flexDirection: 'row' },
  fact: { flex: 1, alignItems: 'center' },
  meal: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  mealBody: { flex: 1, minWidth: 0, gap: 8 },
  mealBodyCompact: { gap: 5 },
  mealBodyTight: { gap: 2 },
  mealHead: { flexDirection: 'row', alignItems: 'baseline', gap: Spacing.two },
  mealKcal: { fontFamily: Fonts.rounded, fontSize: 19, lineHeight: 22, fontWeight: 700 },
  mealMacros: { flexDirection: 'row', gap: 10 },
  mealMacro: { flex: 1, minWidth: 0, gap: 1 },
  miniBar: { marginBottom: 4 },
  tiny: { fontSize: 12, lineHeight: 15, fontVariant: ['tabular-nums'] },
  tinyStrong: { fontSize: 12, lineHeight: 15, fontWeight: 600 },
});
