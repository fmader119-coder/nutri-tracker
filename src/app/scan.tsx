import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, TextInput, View } from 'react-native';

import { BarcodeScanner } from '@/components/barcode-scanner';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Banner, Button } from '@/components/ui/primitives';
import { ScreenTransition } from '@/components/ui/screen-transition';
import { MaxContentWidth, Spacing } from '@/constants/theme';
import { findBundledProduct } from '@/data/food-db';
import { findFoodByBarcode, upsertFood } from '@/data/foods';
import { fetchProductByBarcode } from '@/data/off-api';
import { db } from '@/db/client';
import type { FoodRow } from '@/db/schema';
import { normalizeBarcode, type ScannedFormat } from '@/domain/barcode';
import { productToFood } from '@/domain/food-db';
import { useAddTarget } from '@/hooks/use-add-target';
import { useTheme } from '@/hooks/use-theme';

type ScanState =
  | { kind: 'idle' }
  | { kind: 'looking'; code: string }
  | { kind: 'error'; code: string; message: string };

/** Selbst gedruckte Codes im Geschäft (Waage, Feinkost) beginnen mit 2 und stehen in keiner Datenbank. */
const isStoreCode = (code: string) => code.length === 13 && code.startsWith('2');

/** Barcode scannen oder eintippen; der Treffer ersetzt diesen Bildschirm, zurück geht es also zur Liste. */
export default function ScanScreen() {
  const { params } = useAddTarget();
  const theme = useTheme();
  const [scan, setScan] = useState<ScanState>({ kind: 'idle' });
  const [active, setActive] = useState(true);
  const [manualCode, setManualCode] = useState('');

  useFocusEffect(
    useCallback(() => {
      setActive(true);
      return () => setActive(false);
    }, []),
  );

  const openFood = (food: FoodRow) => router.replace({ pathname: '/food/[id]', params: { id: food.id, ...params } });
  const openNew = (extra: { barcode?: string; name?: string | null; brand?: string | null }) =>
    router.replace({
      pathname: '/food-new',
      params: { ...params, ...Object.fromEntries(Object.entries(extra).filter(([, v]) => v)) },
    });

  const lookup = async (raw: string, format: ScannedFormat = 'unknown') => {
    const n = normalizeBarcode(raw, format);
    if (!n.ok) {
      setScan({
        kind: 'error',
        code: raw,
        message:
          n.reason === 'checksum'
            ? 'Barcode falsch gelesen – bitte nochmal scannen.'
            : 'Das ist kein Lebensmittel-Barcode.',
      });
      return;
    }
    const cached = findFoodByBarcode(db, n.code);
    if (cached) return openFood(cached);
    setScan({ kind: 'looking', code: n.code });
    // Erst die mitgelieferte Datenbank (schnell, stabil), dann live bei Open Food Facts
    const bundled = await findBundledProduct(n.code).catch(() => null);
    if (bundled) return openFood(upsertFood(db, productToFood(bundled)));
    try {
      const res = await fetchProductByBarcode(n.code);
      if (res.status === 'found') return openFood(upsertFood(db, res.food));
      if (res.status === 'not_found' && isStoreCode(n.code)) {
        return setScan({
          kind: 'error',
          code: n.code,
          message:
            'Das ist ein Etikett aus dem Geschäft (z. B. von der Waage). Suche das Lebensmittel bitte nach Namen.',
        });
      }
      openNew({ barcode: n.code, ...(res.status === 'incomplete' ? { name: res.name, brand: res.brand } : {}) });
    } catch (e) {
      setScan({ kind: 'error', code: n.code, message: (e as Error).message });
    }
  };

  return (
    <ThemedView style={styles.flex}>
      <ScreenTransition kind="modal">
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <View>
            <BarcodeScanner active={active} paused={scan.kind !== 'idle'} onScan={lookup} height={360} />
            {scan.kind === 'looking' ? (
              <View style={styles.overlay}>
                <ActivityIndicator color="#fff" />
                <ThemedText type="smallBold" style={styles.overlayText}>
                  Suche {scan.code} …
                </ThemedText>
              </View>
            ) : null}
          </View>

          {scan.kind === 'error' ? (
            <View style={styles.errorBox}>
              <Banner>{scan.message}</Banner>
              <View style={styles.row}>
                <View style={styles.flex}>
                  <Button title="Nochmal" variant="secondary" compact onPress={() => setScan({ kind: 'idle' })} />
                </View>
                <View style={styles.flex}>
                  <Button
                    title="Produkt anlegen"
                    variant="secondary"
                    compact
                    onPress={() => openNew({ barcode: scan.code })}
                  />
                </View>
              </View>
            </View>
          ) : null}

          <View style={styles.row}>
            <TextInput
              value={manualCode}
              onChangeText={(t) => setManualCode(t.replace(/\D/g, ''))}
              placeholder="Barcode eintippen"
              placeholderTextColor={theme.textSecondary}
              keyboardType="number-pad"
              inputMode="numeric"
              accessibilityLabel="Barcode eintippen"
              onSubmitEditing={() => manualCode && lookup(manualCode)}
              style={[styles.codeInput, { color: theme.text, backgroundColor: theme.fill }]}
            />
            <Button title="Suchen" compact disabled={manualCode.length < 8} onPress={() => lookup(manualCode)} />
          </View>
        </ScrollView>
      </ScreenTransition>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: {
    padding: Spacing.three,
    gap: Spacing.three,
    width: '100%',
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
  },
  overlay: {
    position: 'absolute',
    inset: 0,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: 'rgba(0,0,0,0.55)',
  },
  overlayText: { color: '#fff' },
  errorBox: { gap: Spacing.two },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  codeInput: { flex: 1, minWidth: 0, minHeight: 46, fontSize: 17, borderRadius: 12, paddingHorizontal: 12 },
});
