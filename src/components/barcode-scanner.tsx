import { CameraView, useCameraPermissions, type BarcodeScanningResult } from 'expo-camera';
import { useEffect, useRef } from 'react';
import { Platform, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button } from '@/components/ui/primitives';
import type { ScannedFormat } from '@/domain/barcode';
import { prepareBarcodeEngine } from '@/lib/barcode-engine';
import { useTheme } from '@/hooks/use-theme';

const BARCODE_TYPES = ['ean13', 'ean8', 'upc_a', 'upc_e'] as const;

function toFormat(type: string): ScannedFormat {
  const t = type.toLowerCase().replace(/[^a-z0-9]/g, '');
  if (t.includes('ean13')) return 'ean13';
  if (t.includes('ean8')) return 'ean8';
  if (t.includes('upca')) return 'upc_a';
  if (t.includes('upce')) return 'upc_e';
  return 'unknown';
}

/**
 * Kamera-Sucher für Lebensmittel-Barcodes (EAN-13/-8, UPC-A/-E).
 * Meldet jeden Code nur einmal, bis `paused` wieder false wird.
 */
export function BarcodeScanner({
  onScan,
  paused,
  height = 240,
}: {
  onScan: (code: string, format: ScannedFormat) => void;
  paused?: boolean;
  height?: number;
}) {
  const theme = useTheme();
  const [permission, requestPermission] = useCameraPermissions();
  // zuletzt gemeldeter Code: der Scanner liefert denselben Code mehrmals pro Sekunde
  const last = useRef<string | null>(null);

  useEffect(() => {
    prepareBarcodeEngine();
  }, []);
  useEffect(() => {
    if (!paused) last.current = null;
  }, [paused]);

  // Beim ersten Öffnen direkt um Erlaubnis bitten (nur wenn noch nicht abgelehnt)
  useEffect(() => {
    if (permission && !permission.granted && permission.canAskAgain && permission.status === 'undetermined') {
      requestPermission();
    }
  }, [permission, requestPermission]);

  const handle = (r: BarcodeScanningResult) => {
    if (paused || !r.data || r.data === last.current) return;
    last.current = r.data;
    onScan(r.data, toFormat(r.type));
  };

  if (!permission) return <View style={[styles.box, { height, backgroundColor: theme.fill }]} />;

  if (!permission.granted) {
    return (
      <View style={[styles.box, styles.center, { height, backgroundColor: theme.fill }]}>
        <ThemedText type="headline">Kamera für den Barcode-Scanner</ThemedText>
        <ThemedText type="footnote" themeColor="textSecondary" style={styles.text}>
          {permission.canAskAgain
            ? 'Erlaube den Kamerazugriff, um Produkte per Barcode zu finden.'
            : Platform.OS === 'web'
              ? 'Kamerazugriff wurde abgelehnt. Einstellungen → Apps → Safari → Kamera → „Fragen“, dann neu öffnen.'
              : 'Kamerazugriff wurde abgelehnt. Bitte in den Einstellungen erlauben.'}
        </ThemedText>
        {permission.canAskAgain ? <Button title="Kamera erlauben" compact onPress={requestPermission} /> : null}
      </View>
    );
  }

  return (
    <View style={[styles.box, { height }]}>
      <CameraView
        style={StyleSheet.absoluteFill}
        facing="back"
        active={!paused}
        barcodeScannerSettings={{ barcodeTypes: [...BARCODE_TYPES] }}
        onBarcodeScanned={paused ? undefined : handle}
      />
      {/* Zielrahmen */}
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.center]}>
        <View style={styles.frame} />
        <ThemedText type="footnote" style={styles.hint}>
          {paused ? 'Erkannt' : 'Barcode in den Rahmen halten'}
        </ThemedText>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { borderRadius: 22, overflow: 'hidden', borderCurve: 'continuous', backgroundColor: '#000' },
  center: { alignItems: 'center', justifyContent: 'center', gap: 8, padding: 16 },
  text: { textAlign: 'center' },
  frame: {
    width: '78%',
    height: 110,
    borderRadius: 14,
    borderWidth: 3,
    borderColor: 'rgba(255,255,255,0.9)',
  },
  hint: {
    color: '#fff',
    backgroundColor: 'rgba(0,0,0,0.45)',
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 999,
    overflow: 'hidden',
  },
});
