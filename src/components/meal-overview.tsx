import { StyleSheet, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';

import { ThemedText } from '@/components/themed-text';
import { formatNumber, ProgressBar } from '@/components/ui/primitives';
import { Ring } from '@/components/ui/ring';
import { HeroCard } from '@/components/ui/surface';
import { Fonts, Spacing } from '@/constants/theme';
import { MEAL_LABEL_DE, type Meal, type MealProgress, type Progress } from '@/domain/diary';
import { useTheme } from '@/hooks/use-theme';

export const MACROS = [
  { key: 'carbs', label: 'Kohlenhydrate', short: 'Kohlenh.', letter: 'K' },
  { key: 'protein', label: 'Eiweiß', short: 'Eiweiß', letter: 'E' },
  { key: 'fat', label: 'Fett', short: 'Fett', letter: 'F' },
] as const;

/** Wie dicht die Startseite gepackt wird, damit alles ohne Scrollen Platz hat. */
export type Density = 'roomy' | 'compact' | 'tight';

/** „ / 150 g“; ohne Ziel (z. B. fehlendes Körpergewicht) nur „ g“ */
const ofTarget = (p: Progress) => (p.target > 0 ? ` / ${round(p.target)} g` : ' g');
const round = (n: number) => formatNumber(Math.round(n));

/** Übersicht mit Bogen (kcal) und den drei Makros – für den ganzen Tag und für eine Mahlzeit. */
export function EnergyHero({ progress }: { progress: MealProgress }) {
  const { energy } = progress;
  const rest = Math.round(energy.target - energy.consumed);
  const over = rest < 0;
  return (
    <HeroCard>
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
    </HeroCard>
  );
}

/** Tagesübersicht der Startseite: gleiche Werte wie EnergyHero, aber flach genug für einen Bildschirm. */
export function DayHero({
  progress,
  trainingKcal,
  trainingOpen,
  density,
}: {
  progress: MealProgress;
  trainingKcal: number;
  trainingOpen: boolean;
  density: Density;
}) {
  const compact = density !== 'roomy';
  const tight = density === 'tight';
  const { energy } = progress;
  const rest = Math.round(energy.target - energy.consumed);
  const over = rest < 0;
  return (
    <HeroCard style={[styles.dayHero, tight ? styles.dayHeroTight : null]}>
      <View style={styles.heroRow}>
        <Ring
          ratio={energy.ratio}
          size={tight ? 96 : compact ? 108 : 132}
          stroke={compact ? 10 : 12}
          sweep={0.75}
          label={`${round(energy.consumed)} von ${round(energy.target)} Kilokalorien gegessen`}>
          <ThemedText style={[styles.big, compact ? styles.bigCompact : null]}>{round(Math.abs(rest))}</ThemedText>
          <ThemedText type="footnote" themeColor={over ? 'danger' : 'textSecondary'}>
            {over ? 'kcal zu viel' : 'kcal übrig'}
          </ThemedText>
        </Ring>
        <View style={[styles.heroMacros, compact ? styles.heroMacrosCompact : null]}>
          {MACROS.map((m) => (
            <MacroLine key={m.key} label={m.short} color={m.key} p={progress[m.key]} />
          ))}
        </View>
      </View>
      <ThemedText type="footnote" themeColor="textSecondary" style={[styles.tabular, styles.center]} numberOfLines={1}>
        <ThemedText type="footnote" style={styles.strong}>
          {round(energy.consumed)}
        </ThemedText>
        {' von '}
        <ThemedText type="footnote" style={styles.strong}>
          {round(energy.target)} kcal
        </ThemedText>
        {trainingKcal > 0
          ? ` · inkl. ${round(trainingKcal)} fürs Training`
          : trainingOpen
            ? ' · Training noch offen'
            : ''}
      </ThemedText>
    </HeroCard>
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
        <View style={styles.mealMacros}>
          {MACROS.map((m) => (
            <View key={m.key} style={styles.mealMacro}>
              <View style={styles.miniBar}>
                <ProgressBar ratio={progress[m.key].ratio} color={m.key} height={5} />
              </View>
              <ThemedText style={[styles.tiny, { color: theme.textSecondary }]} numberOfLines={1}>
                {compact ? `${m.letter} ` : ''}
                <ThemedText style={styles.tinyStrong}>{round(progress[m.key].consumed)}</ThemedText>
                {ofTarget(progress[m.key])}
              </ThemedText>
              {compact ? null : (
                <ThemedText style={[styles.tiny, { color: theme.textSecondary }]} numberOfLines={1}>
                  {m.short}
                </ThemedText>
              )}
            </View>
          ))}
        </View>
      </View>
    </View>
  );
}

/** Tageszeit als Strichsymbol: Sonnenaufgang, Mittagssonne, Mond, Apfel, Keks. */
function MealIcon({ meal, color }: { meal: Meal; color: string }) {
  const line = {
    stroke: color,
    strokeWidth: 1.8,
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
    fill: 'none',
  } as const;
  return (
    <Svg width={24} height={24} viewBox="0 0 24 24" aria-hidden>
      {meal === 'breakfast' ? (
        <>
          <Path {...line} d="M7.5 16a4.5 4.5 0 0 1 9 0" />
          <Path {...line} d="M3 16h1.5M19.5 16H21M12 6.5V8M5.6 9.6l1.1 1.1M18.4 9.6l-1.1 1.1M5 19.5h14" />
        </>
      ) : meal === 'lunch' ? (
        <>
          <Circle {...line} cx={12} cy={12} r={4} />
          <Path
            {...line}
            d="M12 3.5V5M12 19v1.5M3.5 12H5M19 12h1.5M6 6l1.1 1.1M16.9 16.9 18 18M18 6l-1.1 1.1M7.1 16.9 6 18"
          />
        </>
      ) : meal === 'dinner' ? (
        <Path {...line} d="M19 14.2A7.6 7.6 0 0 1 9.8 5a7.6 7.6 0 1 0 9.2 9.2z" />
      ) : meal === 'snack2' ? (
        <>
          <Path {...line} d="M12.5 4a8 8 0 1 0 7.5 8.5 3.2 3.2 0 0 1-3.7-3.2A3.3 3.3 0 0 1 12.5 4z" />
          <Path {...line} strokeWidth={2.4} d="M9 10.5h.01M9.5 15.5h.01M14.5 14.5h.01" />
        </>
      ) : (
        <>
          <Path
            {...line}
            d="M12 8.5c-1.6-1.3-5.8-1.4-6.4 2.6-.6 4.1 2.2 8.9 4.6 8.9.8 0 1.1-.4 1.8-.4s1 .4 1.8.4c2.4 0 5.2-4.8 4.6-8.9-.6-4-4.8-3.9-6.4-2.6z"
          />
          <Path {...line} d="M12 8.5c0-2 1-3.7 2.8-4.5" />
        </>
      )}
    </Svg>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  tabular: { fontVariant: ['tabular-nums'] },
  strong: { fontWeight: 700 },
  heroRow: { flexDirection: 'row', alignItems: 'center', gap: 18 },
  big: { fontFamily: Fonts.rounded, fontSize: 38, lineHeight: 42, fontWeight: 700, letterSpacing: -0.5 },
  bigCompact: { fontSize: 30, lineHeight: 33 },
  dayHero: { paddingVertical: 12, paddingHorizontal: 16, gap: 4 },
  dayHeroTight: { paddingVertical: 8, gap: 2 },
  center: { textAlign: 'center' },
  heroMacros: { flex: 1, minWidth: 0, gap: 14 },
  heroMacrosCompact: { gap: 8 },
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
