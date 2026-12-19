import { useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, TextInput, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { ScreenTransition } from '@/components/ui/screen-transition';
import { Banner, Button, NumberField, parseNumber, Section } from '@/components/ui/primitives';
import { MaxContentWidth, Spacing } from '@/constants/theme';
import { ClaudeError, testApiKey } from '@/ai/claude';
import { setLocal } from '@/data/local';
import { db } from '@/db/client';
import { useLocalValue } from '@/hooks/use-training';
import { useTheme } from '@/hooks/use-theme';

export default function ClaudeSettingsScreen() {
  const theme = useTheme();
  const stored = useLocalValue('anthropicApiKey');
  const storedMaxHr = useLocalValue('maxHr');
  const [key, setKey] = useState('');
  const [maxHr, setMaxHr] = useState(storedMaxHr ?? '');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: 'info' | 'warning'; text: string } | null>(null);

  const save = async () => {
    const value = key.trim();
    setBusy(true);
    setMsg(null);
    try {
      await testApiKey(value);
      setLocal(db, 'anthropicApiKey', value);
      setKey('');
      setMsg({ tone: 'info', text: 'Schlüssel geprüft und gespeichert.' });
    } catch (e) {
      setMsg({ tone: 'warning', text: e instanceof ClaudeError ? e.message : (e as Error).message });
    } finally {
      setBusy(false);
    }
  };

  const saveMaxHr = () => {
    const n = parseNumber(maxHr);
    if (maxHr.trim() && !(n && n > 120 && n < 230)) {
      setMsg({ tone: 'warning', text: 'HFmax bitte zwischen 120 und 230 angeben.' });
      return;
    }
    setLocal(db, 'maxHr', n ? String(Math.round(n)) : null);
    setMsg({
      tone: 'info',
      text: n ? `HFmax ${Math.round(n)} gespeichert – gilt für neue Uploads.` : 'HFmax wird geschätzt.',
    });
  };

  return (
    <ThemedView style={styles.flex}>
      <ScreenTransition kind="push">
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <Section
            title="Anthropic-API-Schlüssel"
            footer={
              'Claude wertet deine Tagesbeschreibung aus und schätzt Trainings ein. Den Schlüssel erstellst du in der ' +
              'Claude Console (platform.claude.com → API Keys). Er wird nur auf diesem Gerät gespeichert, nie synchronisiert, ' +
              'und geht direkt an api.anthropic.com. Jede Anfrage kostet ein paar Cent (Claude Opus 5.5). ' +
              'Lehnt das Modell eine Anfrage ab, antwortet automatisch ein Ersatzmodell (serverseitiger Fallback).'
            }>
            <ThemedText type="footnote" themeColor="textSecondary">
              {stored ? `Gespeichert: ${stored.slice(0, 10)}…${stored.slice(-4)}` : 'Noch kein Schlüssel gespeichert.'}
            </ThemedText>
            <TextInput
              value={key}
              onChangeText={setKey}
              placeholder="sk-ant-…"
              placeholderTextColor={theme.textSecondary}
              autoCapitalize="none"
              autoCorrect={false}
              secureTextEntry
              accessibilityLabel="API-Schlüssel"
              style={[styles.input, { backgroundColor: theme.fill, color: theme.text }]}
            />
            <View style={styles.row}>
              <View style={styles.flex}>
                <Button
                  title={busy ? 'Wird geprüft …' : 'Prüfen & speichern'}
                  onPress={save}
                  disabled={busy || !key.trim()}
                  icon={busy ? <ActivityIndicator color={theme.onAccent} /> : undefined}
                />
              </View>
              {stored ? (
                <Button title="Löschen" variant="danger" onPress={() => setLocal(db, 'anthropicApiKey', null)} />
              ) : null}
            </View>
          </Section>

          <Section
            title="Maximale Herzfrequenz"
            footer="Für die Herzfrequenzzonen. Leer lassen, dann wird sie aus deinen Trainings geschätzt (mind. 185). Am genauesten ist ein Wert aus einem Leistungstest.">
            <View style={styles.row}>
              <View style={styles.flex}>
                <NumberField value={maxHr} onChangeText={setMaxHr} unit="bpm" placeholder="z. B. 192" />
              </View>
              <Button title="Speichern" compact onPress={saveMaxHr} />
            </View>
          </Section>

          {msg ? <Banner tone={msg.tone}>{msg.text}</Banner> : null}
        </ScrollView>
      </ScreenTransition>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: { padding: Spacing.three, gap: Spacing.four, width: '100%', maxWidth: MaxContentWidth, alignSelf: 'center' },
  input: { minHeight: 46, borderRadius: 12, paddingHorizontal: 12, fontSize: 17 },
  row: { flexDirection: 'row', gap: Spacing.two, alignItems: 'center' },
});
