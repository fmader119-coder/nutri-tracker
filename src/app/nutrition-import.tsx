import * as Clipboard from 'expo-clipboard';
import { useState } from 'react';
import { ScrollView, StyleSheet, TextInput, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Banner, Button, Chip, formatNumber, Section } from '@/components/ui/primitives';
import { ScreenTransition } from '@/components/ui/screen-transition';
import { MaxContentWidth, Spacing } from '@/constants/theme';
import { clearHistory, historyQuery, importHistory } from '@/data/nutrition-history';
import { db } from '@/db/client';
import { useLiveQuery } from '@/db/live';
import { nutritionHistory } from '@/db/schema';
import { formatShortDate } from '@/domain/dates';
import { parseNutritionText } from '@/domain/nutrition-import';
import { STAT_NUTRIENT_LABEL, STAT_NUTRIENTS, statUnit, type StatNutrient } from '@/domain/stats';
import { useTheme } from '@/hooks/use-theme';

/** Namen in Apple Health */
const HEALTH_NAME: Record<StatNutrient, string> = {
  energy: 'Nahrungsenergie',
  protein: 'Protein',
  fat: 'Fett gesamt',
  carbs: 'Kohlenhydrate',
};

const STEPS = [
  'Kurzbefehle-App: den Kurzbefehl fürs Gewicht gedrückt halten → „Duplizieren“ und die Kopie zum Bearbeiten öffnen.',
  '„Typ ist“ auf „Nahrungsenergie“ (Kalorien) stellen und „Gruppieren nach“ auf „Tag“. Erscheint „Fehlende ergänzen“, ausschalten.',
  'Kurzbefehl starten, hier „Kalorien“ wählen, einfügen und übernehmen.',
  'Dasselbe mit Typ „Protein“, „Fett gesamt“ und „Kohlenhydrate“ wiederholen. Mehr als den Typ musst du nicht ändern.',
];

const dayCount = (n: number) => `${n} ${n === 1 ? 'Tag' : 'Tage'}`;
/** Die letzten fünf, neueste zuerst */
const recent = (dates: string[]) =>
  dates.toReversed().slice(0, 5).map(formatShortDate).join(', ') + (dates.length > 5 ? ' …' : '');

export default function NutritionImportScreen() {
  const theme = useTheme();
  const rows = useLiveQuery(() => historyQuery(db).all(), [nutritionHistory]);
  const [nutrient, setNutrient] = useState<StatNutrient>('energy');
  const [text, setText] = useState('');
  const [msg, setMsg] = useState<{ tone: 'info' | 'warning'; text: string } | null>(null);
  const [confirm, setConfirm] = useState(false);

  const { days, skipped, missing, error } = parseNutritionText(text, nutrient);
  const unit = statUnit(nutrient);
  const count = (n: StatNutrient) => rows.filter((r) => r[n] != null).length;
  // Noch die Werte vom letzten Mal in der Zwischenablage?
  const stored = new Map(rows.map((r) => [r.date, r]));
  const copyOf =
    days.length > 2
      ? STAT_NUTRIENTS.find((n) => n !== nutrient && days.every((d) => stored.get(d.date)?.[n] === d.value))
      : undefined;

  const choose = (n: StatNutrient) => {
    setNutrient(n);
    setText('');
    setMsg(null);
  };

  const paste = async () => {
    setMsg(null);
    try {
      const t = await Clipboard.getStringAsync();
      if (!t) setMsg({ tone: 'warning', text: 'Die Zwischenablage ist leer.' });
      setText(t);
    } catch {
      setMsg({ tone: 'warning', text: 'Kein Zugriff auf die Zwischenablage – bitte unten manuell einfügen.' });
    }
  };

  const save = () => {
    importHistory(db, nutrient, days);
    const next = STAT_NUTRIENTS.find((n) => n !== nutrient && count(n) === 0);
    setMsg({
      tone: 'info',
      text: `${STAT_NUTRIENT_LABEL[nutrient]}: ${days.length} Tage übernommen.${next ? ` Weiter mit Typ „${HEALTH_NAME[next]}“.` : ' Du findest sie in der Statistik.'}`,
    });
    setText('');
    if (next) setNutrient(next);
  };

  return (
    <ThemedView style={styles.flex}>
      <ScreenTransition kind="modal">
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <Section
            title="Importieren"
            footer="Die Werte erscheinen nur in der Statistik, ohne Mahlzeiten und ohne Ziel. An Tagen mit eigenen Einträgen im Tagebuch zählen deine Einträge.">
            <View style={styles.chips}>
              {STAT_NUTRIENTS.map((n) => (
                <Chip
                  key={n}
                  label={`${STAT_NUTRIENT_LABEL[n]}${count(n) ? ' ✓' : ''}`}
                  accessibilityLabel={`${STAT_NUTRIENT_LABEL[n]}, ${count(n)} Tage importiert`}
                  selected={n === nutrient}
                  onPress={() => choose(n)}
                />
              ))}
            </View>
            {msg ? <Banner tone={msg.tone}>{msg.text}</Banner> : null}
            <Button title={`${STAT_NUTRIENT_LABEL[nutrient]} einfügen`} variant="secondary" onPress={paste} />
            <TextInput
              value={text}
              onChangeText={setText}
              multiline
              placeholder={
                nutrient === 'energy' ? '17. Dez. 2026 um 00:00;2.180 kcal' : '17. Dez. 2026 um 00:00;132,5 g'
              }
              placeholderTextColor={theme.textSecondary}
              accessibilityLabel={`Werte für ${STAT_NUTRIENT_LABEL[nutrient]}`}
              style={[styles.input, { backgroundColor: theme.fill, color: theme.text }]}
            />
            {days.length ? (
              <ThemedText type="footnote" themeColor="textSecondary" style={styles.tabular}>
                {`${days.length} Tage erkannt (${formatShortDate(days[0].date)} ${days[0].date.slice(0, 4)} – ${formatShortDate(days[days.length - 1].date)} ${days[days.length - 1].date.slice(0, 4)}), Ø ${formatNumber(days.reduce((s, d) => s + d.value, 0) / days.length)} ${unit} pro Tag`}
              </ThemedText>
            ) : text.trim() ? (
              <Banner>{error ?? 'Keine Werte erkannt. Jede Zeile braucht ein Datum und einen Wert.'}</Banner>
            ) : null}
            {skipped.length ? <Banner>{`${dayCount(skipped.length)} nicht lesbar: ${recent(skipped)}`}</Banner> : null}
            {missing.length ? (
              <ThemedText type="footnote" themeColor="textSecondary">
                {`Für ${dayCount(missing.length)} dazwischen steht nichts im kopierten Text: ${recent(missing)}`}
              </ThemedText>
            ) : null}
            {copyOf ? (
              <Banner>{`Das sind dieselben Werte wie bei ${STAT_NUTRIENT_LABEL[copyOf]}. Hast du im Kurzbefehl den Typ geändert?`}</Banner>
            ) : null}
            <Button title="Übernehmen" onPress={save} disabled={!days.length || !!copyOf} />
          </Section>

          <Section title="So geht’s" footer="Voraussetzung: Die andere App schreibt ihre Werte in Apple Health.">
            {STEPS.map((s, i) => (
              <View key={i} style={styles.step}>
                <View style={[styles.num, { backgroundColor: theme.accentSoft }]}>
                  <ThemedText type="smallBold" style={{ color: theme.accentText }}>
                    {i + 1}
                  </ThemedText>
                </View>
                <ThemedText type="small" style={styles.flex}>
                  {s}
                </ThemedText>
              </View>
            ))}
          </Section>

          {rows.length ? (
            <Button
              title={confirm ? `Wirklich ${rows.length} importierte Tage löschen?` : 'Importierte Werte löschen'}
              variant="danger"
              onPress={() => {
                if (confirm) clearHistory(db);
                setConfirm(!confirm);
                setMsg(null);
              }}
            />
          ) : null}
        </ScrollView>
      </ScreenTransition>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  tabular: { fontVariant: ['tabular-nums'] },
  content: { padding: Spacing.three, gap: Spacing.four, width: '100%', maxWidth: MaxContentWidth, alignSelf: 'center' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  step: { flexDirection: 'row', gap: 12, alignItems: 'flex-start' },
  num: { width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  input: { height: 96, borderRadius: 12, padding: 12, fontSize: 16, textAlignVertical: 'top' },
});
