import { Pressable, StyleSheet, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { ThemedText } from '@/components/themed-text';
import { formatNumber, Section, Separator } from '@/components/ui/primitives';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

export interface FoodListItem {
  key: string;
  name: string;
  /** Marke und Menge, auf die sich `kcal` bezieht */
  detail: string;
  kcal: number;
  /** eben hinzugefügt: Der Knopf zeigt einen Haken und nimmt es wieder zurück */
  added: boolean;
  /** ohne: Die Zeile selbst ist nicht antippbar */
  onPress?: () => void;
  onToggle: () => void;
}

/** Liste zum schnellen Eintragen: Plus übernimmt die gezeigte Menge, die Zeile öffnet die Details. */
export function FoodList({ title, items, onMore }: { title: string; items: FoodListItem[]; onMore?: () => void }) {
  const theme = useTheme();
  return (
    <Section title={title} style={styles.list}>
      {items.map((r, i) => (
        <View key={r.key}>
          {i > 0 ? <Separator inset={Spacing.three} /> : null}
          <View style={styles.item}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${r.name}, ${r.detail}, ${Math.round(r.kcal)} Kilokalorien. Öffnen`}
              disabled={!r.onPress}
              onPress={r.onPress}
              style={({ pressed }) => [styles.main, { opacity: pressed ? 0.6 : 1 }]}>
              <View style={styles.flex}>
                <ThemedText type="smallBold" numberOfLines={2}>
                  {r.name}
                </ThemedText>
                <ThemedText type="footnote" themeColor="textSecondary" numberOfLines={1}>
                  {r.detail}
                </ThemedText>
              </View>
              <ThemedText type="small" style={styles.tabular}>
                {`${formatNumber(Math.round(r.kcal))} kcal`}
              </ThemedText>
            </Pressable>
            <AddButton added={r.added} name={r.name} onPress={r.onToggle} />
          </View>
        </View>
      ))}
      {onMore ? (
        <>
          <Separator inset={Spacing.three} />
          <Pressable
            accessibilityRole="button"
            onPress={onMore}
            style={({ pressed }) => [styles.more, { backgroundColor: pressed ? theme.fill : 'transparent' }]}>
            <ThemedText type="smallBold" style={{ color: theme.accentText }}>
              Mehr anzeigen
            </ThemedText>
          </Pressable>
        </>
      ) : null}
    </Section>
  );
}

function AddButton({ added, name, onPress }: { added: boolean; name: string; onPress: () => void }) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={added ? `${name} wieder entfernen` : `${name} hinzufügen`}
      onPress={onPress}
      style={({ pressed }) => [styles.add, { opacity: pressed ? 0.6 : 1 }]}>
      <View style={[styles.addCircle, { backgroundColor: added ? theme.accent : theme.accentSoft }]}>
        <Svg width={18} height={18} viewBox="0 0 18 18">
          <Path
            d={added ? 'M4 9.5 7.5 13 14 5.5' : 'M9 3.5v11M3.5 9h11'}
            stroke={added ? theme.onAccent : theme.accentText}
            strokeWidth={2.2}
            strokeLinecap="round"
            strokeLinejoin="round"
            fill="none"
          />
        </Svg>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  tabular: { fontVariant: ['tabular-nums'] },
  list: { paddingVertical: 4, paddingHorizontal: 0, gap: 0, overflow: 'hidden' },
  item: { flexDirection: 'row', alignItems: 'center' },
  main: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingLeft: Spacing.three,
    paddingVertical: 10,
    minHeight: 58,
  },
  add: { width: 58, minHeight: 58, alignItems: 'center', justifyContent: 'center' },
  addCircle: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  more: { minHeight: 48, justifyContent: 'center', paddingHorizontal: Spacing.three },
});
