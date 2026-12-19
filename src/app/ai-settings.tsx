import { useState } from 'react';
import { ActivityIndicator, Linking, ScrollView, StyleSheet, TextInput, View } from 'react-native';

import { AI_NAME, AiError, pickProvider, type AiProvider } from '@/ai';
import { testClaudeKey } from '@/ai/claude';
import { detectGeminiModel } from '@/ai/gemini';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { ScreenTransition } from '@/components/ui/screen-transition';
import { Banner, Button, NumberField, parseNumber, Section, Segmented } from '@/components/ui/primitives';
import { MaxContentWidth, Spacing } from '@/constants/theme';
import { setLocal } from '@/data/local';
import { db } from '@/db/client';
import { useLocalValue } from '@/hooks/use-training';
import { useTheme } from '@/hooks/use-theme';

const PROVIDERS = [
  { value: 'gemini', label: 'Gemini (kostenlos)' },
  { value: 'claude', label: 'Claude' },
] as const;

const mask = (k: string) => `${k.slice(0, 8)}…${k.slice(-4)}`;

export default function AiSettingsScreen() {
  const theme = useTheme();
  const geminiKey = useLocalValue('geminiApiKey');
  const geminiModel = useLocalValue('geminiModel');
  const claudeKey = useLocalValue('anthropicApiKey');
  const preferred = useLocalValue('aiProvider');
  const storedMaxHr = useLocalValue('maxHr');
  const active = pickProvider({ preferred, geminiKey, claudeKey });
  const [tab, setTab] = useState<AiProvider>((preferred as AiProvider | null) ?? active ?? 'gemini');
  const [key, setKey] = useState('');
  const [maxHr, setMaxHr] = useState(storedMaxHr ?? '');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: 'info' | 'warning'; text: string } | null>(null);

  const choose = (p: AiProvider) => {
    setTab(p);
    setKey('');
    setMsg(null);
    setLocal(db, 'aiProvider', p);
  };

  const save = async () => {
    const value = key.trim();
    setBusy(true);
    setMsg(null);
    try {
      if (tab === 'gemini') {
        const model = await detectGeminiModel(value);
        setLocal(db, 'geminiApiKey', value);
        setLocal(db, 'geminiModel', model);
        setMsg({ tone: 'info', text: `Schlüssel funktioniert – verwendet wird ${model}.` });
      } else {
        await testClaudeKey(value);
        setLocal(db, 'anthropicApiKey', value);
        setMsg({ tone: 'info', text: 'Schlüssel geprüft und gespeichert.' });
      }
      setLocal(db, 'aiProvider', tab);
      setKey('');
    } catch (e) {
      setMsg({ tone: 'warning', text: e instanceof AiError ? e.message : (e as Error).message });
    } finally {
      setBusy(false);
    }
  };

  const remove = () => {
    if (tab === 'gemini') {
      setLocal(db, 'geminiApiKey', null);
      setLocal(db, 'geminiModel', null);
    } else {
      setLocal(db, 'anthropicApiKey', null);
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

  const stored = tab === 'gemini' ? geminiKey : claudeKey;

  return (
    <ThemedView style={styles.flex}>
      <ScreenTransition kind="push">
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <Section
            title="Anbieter"
            footer={
              active
                ? `Aktiv: ${AI_NAME[active]}. Die KI wertet Tagesbeschreibungen aus, schätzt Trainings ein und liest Nährwerttabellen ab.`
                : 'Die KI wertet Tagesbeschreibungen aus, schätzt Trainings ein und liest Nährwerttabellen ab.'
            }>
            <Segmented options={PROVIDERS} value={tab} onChange={choose} />
          </Section>

          <Section
            title={tab === 'gemini' ? 'Gemini-API-Schlüssel' : 'Anthropic-API-Schlüssel'}
            footer={
              tab === 'gemini'
                ? 'Kostenlos, ohne Kreditkarte: in Google AI Studio mit deinem Google-Konto anmelden → „Get API key“ → ' +
                  '„Create API key“, Schlüssel kopieren und hier einfügen. Das passende Flash-Modell wird automatisch gewählt. ' +
                  'Im kostenlosen Kontingent gibt es Tageslimits, und Google kann Eingaben zur Verbesserung seiner Produkte ' +
                  'verwenden. Der Schlüssel bleibt nur auf diesem Gerät.'
                : 'Kostenpflichtig (ein paar Cent pro Anfrage). Schlüssel in der Claude Console erstellen ' +
                  '(platform.claude.com → API Keys). Lehnt das Modell eine Anfrage ab, antwortet automatisch ein ' +
                  'Ersatzmodell. Der Schlüssel bleibt nur auf diesem Gerät.'
            }>
            {tab === 'gemini' ? (
              <Button
                title="Google AI Studio öffnen"
                variant="secondary"
                onPress={() => Linking.openURL('https://aistudio.google.com/apikey')}
              />
            ) : null}
            <ThemedText type="footnote" themeColor="textSecondary">
              {stored
                ? `Gespeichert: ${mask(stored)}${tab === 'gemini' && geminiModel ? ` · ${geminiModel}` : ''}`
                : 'Noch kein Schlüssel gespeichert.'}
            </ThemedText>
            <TextInput
              value={key}
              onChangeText={setKey}
              placeholder={tab === 'gemini' ? 'AIza…' : 'sk-ant-…'}
              placeholderTextColor={theme.textSecondary}
              autoCapitalize="none"
              autoCorrect={false}
              secureTextEntry
              accessibilityLabel={`${AI_NAME[tab]}-API-Schlüssel`}
              style={[styles.input, { backgroundColor: theme.fill, color: theme.text }]}
            />
            <View style={styles.row}>
              <View style={styles.flex}>
                <Button
                  title={busy ? 'Wird geprüft …' : 'Speichern'}
                  onPress={save}
                  disabled={busy || !key.trim()}
                  icon={busy ? <ActivityIndicator color={theme.onAccent} /> : undefined}
                />
              </View>
              {stored ? <Button title="Löschen" variant="danger" onPress={remove} /> : null}
            </View>
          </Section>

          {msg ? <Banner tone={msg.tone}>{msg.text}</Banner> : null}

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
