import * as Clipboard from 'expo-clipboard';
import { router } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, TextInput, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { ScreenTransition } from '@/components/ui/screen-transition';
import { Banner, Button, formatNumber, Section } from '@/components/ui/primitives';
import { MaxContentWidth, Spacing } from '@/constants/theme';
import { setWeights } from '@/data/weights';
import { db } from '@/db/client';
import { parseWeightText } from '@/domain/weight-import';
import { useTheme } from '@/hooks/use-theme';

const STEPS = [
  'Xiaomi Home: bei der Waage „Mit Apple Health synchronisieren“ einschalten und das Schreiben von „Gewicht“ erlauben.',
  'Kurzbefehle-App → „+“ → nach „Health“ suchen → Aktion „Health-Messungen suchen“. Typ „Gewicht“, Sortieren nach „Startdatum“, „Begrenzen“ aus. Kein weiterer Filter, dann kommen alle Werte.',
  'Aktion „Mit jedem wiederholen“ hinzufügen. Hinein kommt die Aktion „Text“: Wiederholungsobjekt (Startdatum), dann „;“, dann Wiederholungsobjekt (Wert).',
  'Nach „Wiederholen beenden“: Aktion „Text kombinieren“ mit den Wiederholungsergebnissen, getrennt durch neue Zeilen.',
  'Aktion „In Zwischenablage kopieren“. Kurzbefehl benennen, z. B. „Gewicht für NutriTrack“.',
  'Kurzbefehl ausführen, Zugriff auf Health erlauben, dann hier „Aus Zwischenablage einfügen“ tippen.',
];

export default function WeightImportScreen() {
  const theme = useTheme();
  const [text, setText] = useState('');
  const [msg, setMsg] = useState<{ tone: 'info' | 'warning'; text: string } | null>(null);
  const parsed = parseWeightText(text);

  const paste = async () => {
    try {
      const t = await Clipboard.getStringAsync();
      if (!t) setMsg({ tone: 'warning', text: 'Die Zwischenablage ist leer.' });
      setText(t);
    } catch {
      setMsg({ tone: 'warning', text: 'Kein Zugriff auf die Zwischenablage – bitte unten manuell einfügen.' });
    }
  };

  const save = () => {
    setWeights(db, parsed);
    setMsg({ tone: 'info', text: `${parsed.length} Werte übernommen.` });
    setText('');
    setTimeout(() => router.back(), 600);
  };

  return (
    <ThemedView style={styles.flex}>
      <ScreenTransition kind="modal">
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <Section
            title="Einmal einrichten"
            footer="Eine Web-App kann Apple Health nicht direkt lesen – der Kurzbefehl ist die Brücke. Danach dauert der Import zwei Tipps.">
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

          <Section
            title="Importieren"
            footer="Eine Zeile pro Messung, z. B. „2026-12-18;81,4“. Pro Tag zählt die späteste Messung; schon eingetragene Werte dieser Tage werden ersetzt.">
            <Button title="Aus Zwischenablage einfügen" variant="secondary" onPress={paste} />
            <TextInput
              value={text}
              onChangeText={setText}
              multiline
              placeholder={'2026-12-17;81,4\n18.12.2026 07:10;81,2'}
              placeholderTextColor={theme.textSecondary}
              accessibilityLabel="Gewichtswerte"
              style={[styles.input, { backgroundColor: theme.fill, color: theme.text }]}
            />
            {parsed.length ? (
              <ThemedText type="footnote" themeColor="textSecondary" style={styles.tabular}>
                {parsed.length} Tage erkannt:{' '}
                {parsed
                  .slice(-5)
                  .map((w) => `${w.date.slice(8)}.${w.date.slice(5, 7)}. ${formatNumber(w.weightKg, 1)} kg`)
                  .join(' · ')}
                {parsed.length > 5 ? ' …' : ''}
              </ThemedText>
            ) : text.trim() ? (
              <Banner>Keine Werte erkannt. Jede Zeile braucht ein Datum und ein Gewicht.</Banner>
            ) : null}
            <Button title={`${parsed.length || ''} Werte übernehmen`.trim()} onPress={save} disabled={!parsed.length} />
            {msg ? <Banner tone={msg.tone}>{msg.text}</Banner> : null}
          </Section>
        </ScrollView>
      </ScreenTransition>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  tabular: { fontVariant: ['tabular-nums'] },
  content: { padding: Spacing.three, gap: Spacing.four, width: '100%', maxWidth: MaxContentWidth, alignSelf: 'center' },
  step: { flexDirection: 'row', gap: 12, alignItems: 'flex-start' },
  num: { width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  input: { minHeight: 110, borderRadius: 12, padding: 12, fontSize: 15, textAlignVertical: 'top' },
});
