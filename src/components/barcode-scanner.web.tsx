import { createElement, useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button } from '@/components/ui/primitives';
import type { ScannedFormat } from '@/domain/barcode';
import { useTheme } from '@/hooks/use-theme';
import { prepareBarcodeReader, readBarcode, readBarcodeFromFile } from '@/lib/barcode-reader';

/** Abstand zwischen zwei Leseversuchen; lässt der Oberfläche Luft. */
const PAUSE_MS = 70;

// Kamera-Eigenschaften, die im TypeScript-DOM noch fehlen
type CameraCaps = MediaTrackCapabilities & {
  torch?: boolean;
  zoom?: { min: number; max: number };
  focusMode?: string[];
};
type CameraSetting = { torch?: boolean; zoom?: number; focusMode?: string };

const applySetting = (track: MediaStreamTrack, setting: CameraSetting) =>
  track.applyConstraints({ advanced: [setting as MediaTrackConstraintSet] });

/**
 * Eigener Barcode-Scanner fürs Web. Gegenüber dem Standard-Baustein:
 * - Full-HD-Bild statt 640×480, feine Striche bleiben lesbar
 * - 2-fach-Zoom: Man hält das Produkt weiter weg, dort kann die iPhone-Kamera scharfstellen
 * - liest abwechselnd den Streifen in der Mitte (scharf) und das ganze Bild (auch gedreht)
 * - ein Code zählt erst, wenn er zweimal gleich gelesen wurde
 * - Licht (falls das Gerät es im Browser erlaubt) und Foto als Ausweg
 */
export function BarcodeScanner({
  onScan,
  active = true,
  paused,
  height = 250,
}: {
  onScan: (code: string, format: ScannedFormat) => void;
  /** Kamera an/aus */
  active?: boolean;
  /** Kamera bleibt an, es wird aber nichts gemeldet */
  paused?: boolean;
  height?: number;
}) {
  const theme = useTheme();
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [track, setTrack] = useState<MediaStreamTrack | null>(null);
  const [problem, setProblem] = useState<'denied' | 'none' | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [torch, setTorch] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [photo, setPhoto] = useState<'idle' | 'busy' | 'nothing'>('idle');
  const fileInput = useRef<HTMLInputElement | null>(null);
  const report = useRef(onScan);
  useEffect(() => {
    report.current = onScan;
  });

  const caps = (track?.getCapabilities?.() ?? {}) as CameraCaps;
  const canZoom = !!caps.zoom && caps.zoom.max >= 2;

  // Kamera öffnen und beim Verlassen zuverlässig schließen
  useEffect(() => {
    const video = videoRef.current;
    if (!active || !video) return;
    let stream: MediaStream | null = null;
    let cancelled = false;
    prepareBarcodeReader().catch(() => {});
    (async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new DOMException('', 'NotFoundError');
        stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } },
        });
        if (cancelled) return stream.getTracks().forEach((t) => t.stop());
        const t = stream.getVideoTracks()[0];
        const c = (t.getCapabilities?.() ?? {}) as CameraCaps;
        if (c.focusMode?.includes('continuous')) await applySetting(t, { focusMode: 'continuous' }).catch(() => {});
        let z = 1;
        if (c.zoom && c.zoom.max >= 2)
          z = await applySetting(t, { zoom: 2 }).then(
            () => 2,
            () => 1,
          );
        if (cancelled) return;
        video.srcObject = stream;
        await video.play().catch(() => {});
        setProblem(null);
        setZoom(z);
        setTorch(false);
        setTrack(t);
      } catch (e) {
        if (!cancelled) setProblem((e as DOMException).name === 'NotAllowedError' ? 'denied' : 'none');
      }
    })();
    return () => {
      cancelled = true;
      stream?.getTracks().forEach((t) => t.stop());
      video.srcObject = null;
      setTrack(null);
    };
  }, [active, attempt]);

  // Leseschleife
  useEffect(() => {
    const video = videoRef.current;
    if (!track || !video || paused) return;
    let stop = false;
    let timer: ReturnType<typeof setTimeout>;
    let round = 0;
    let previous = '';
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!;

    const tick = async () => {
      if (video.readyState >= 2 && video.videoWidth && !document.hidden) {
        const full = round++ % 3 === 2;
        // sichtbarer Ausschnitt des Videos (object-fit: cover), beim Streifen nur die Mitte
        const scale = Math.max(video.clientWidth / video.videoWidth, video.clientHeight / video.videoHeight);
        const w = Math.min(video.videoWidth, video.clientWidth / scale);
        const visibleH = Math.min(video.videoHeight, video.clientHeight / scale);
        const h = full ? visibleH : visibleH * 0.5;
        const k = Math.min(1, (full ? 1000 : 1400) / w);
        canvas.width = Math.max(1, Math.round(w * k));
        canvas.height = Math.max(1, Math.round(h * k));
        ctx.drawImage(
          video,
          (video.videoWidth - w) / 2,
          (video.videoHeight - h) / 2,
          w,
          h,
          0,
          0,
          canvas.width,
          canvas.height,
        );
        const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const hit = await readBarcode(image, full).catch(() => null);
        if (stop) return;
        if (hit) {
          if (hit.code === previous) {
            previous = '';
            navigator.vibrate?.(40);
            report.current(hit.code, hit.format);
            // Meldet der Bildschirm „pausiert“, endet die Schleife; sonst kurz warten statt sofort zu wiederholen
            timer = setTimeout(tick, 1500);
            return;
          }
          previous = hit.code;
        }
      }
      if (!stop) timer = setTimeout(tick, PAUSE_MS);
    };
    tick();
    return () => {
      stop = true;
      clearTimeout(timer);
    };
  }, [track, paused]);

  const toggleTorch = useCallback(async () => {
    if (track)
      await applySetting(track, { torch: !torch }).then(
        () => setTorch(!torch),
        () => {},
      );
  }, [track, torch]);

  const toggleZoom = useCallback(async () => {
    const next = zoom === 2 ? 1 : 2;
    if (track)
      await applySetting(track, { zoom: next }).then(
        () => setZoom(next),
        () => {},
      );
  }, [track, zoom]);

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    setPhoto('busy');
    const hit = await readBarcodeFromFile(file).catch(() => null);
    setPhoto(hit ? 'idle' : 'nothing');
    if (hit) onScan(hit.code, hit.format);
  };

  return (
    <View style={[styles.box, { height, backgroundColor: problem ? theme.backgroundElement : '#10151F' }]}>
      {createElement('video', {
        ref: videoRef,
        muted: true,
        playsInline: true,
        'aria-hidden': true,
        style: { position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' },
      })}
      {createElement('input', {
        ref: fileInput,
        type: 'file',
        accept: 'image/*',
        capture: 'environment',
        'aria-hidden': true,
        tabIndex: -1,
        style: { display: 'none' },
        onChange: (e: { target: HTMLInputElement }) => {
          onFile(e.target.files?.[0]);
          e.target.value = '';
        },
      })}
      {problem ? (
        <View style={[StyleSheet.absoluteFill, styles.center, { backgroundColor: theme.backgroundElement }]}>
          <ThemedText type="headline">
            {problem === 'denied' ? 'Kamera nicht erlaubt' : 'Keine Kamera verfügbar'}
          </ThemedText>
          <ThemedText type="footnote" themeColor="textSecondary" style={styles.text}>
            {problem === 'denied'
              ? 'iPhone: Einstellungen → Apps → Safari → Kamera → „Fragen“, dann die App neu öffnen. Oder fotografiere den Barcode.'
              : 'Fotografiere den Barcode oder tippe die Nummer ein.'}
          </ThemedText>
          <View style={styles.row}>
            <Button title="Nochmal" variant="secondary" compact onPress={() => setAttempt((n) => n + 1)} />
            <Button title="Foto" compact onPress={() => fileInput.current?.click()} />
          </View>
        </View>
      ) : (
        <>
          <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.center]}>
            <View style={styles.frame}>
              <View style={[styles.line, { backgroundColor: theme.accent }]} />
            </View>
          </View>
          <View style={styles.bar} pointerEvents="box-none">
            <ThemedText type="footnote" style={styles.hint} numberOfLines={1}>
              {photo === 'busy'
                ? 'Lese Foto …'
                : photo === 'nothing'
                  ? 'Kein Barcode im Foto'
                  : 'Etwa 20 cm Abstand halten'}
            </ThemedText>
            <View style={styles.row}>
              {caps.torch ? <Tool label="Licht" selected={torch} onPress={toggleTorch} /> : null}
              {canZoom ? <Tool label={`${zoom}×`} a11y={`Zoom ${zoom}-fach, umschalten`} onPress={toggleZoom} /> : null}
              <Tool label="Foto" a11y="Barcode fotografieren" onPress={() => fileInput.current?.click()} />
            </View>
          </View>
        </>
      )}
    </View>
  );
}

function Tool({
  label,
  a11y,
  selected,
  onPress,
}: {
  label: string;
  a11y?: string;
  selected?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={a11y ?? label}
      accessibilityState={{ selected }}
      onPress={onPress}
      hitSlop={6}
      style={({ pressed }) => [styles.tool, selected && styles.toolOn, { opacity: pressed ? 0.7 : 1 }]}>
      <ThemedText type="footnote" style={[styles.toolLabel, selected && styles.toolLabelOn]}>
        {label}
      </ThemedText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  box: { borderRadius: 24, overflow: 'hidden', borderCurve: 'continuous' },
  center: { alignItems: 'center', justifyContent: 'center', gap: 10, padding: 16 },
  text: { textAlign: 'center' },
  row: { flexDirection: 'row', gap: 8 },
  frame: {
    width: '76%',
    height: 112,
    marginBottom: 34,
    borderRadius: 18,
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.85)',
    justifyContent: 'center',
  },
  line: { height: 2, marginHorizontal: 14, borderRadius: 1, opacity: 0.9 },
  bar: {
    position: 'absolute',
    left: 12,
    right: 12,
    bottom: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  hint: { color: '#fff', flexShrink: 1, textShadowColor: 'rgba(0,0,0,0.7)', textShadowRadius: 3 },
  tool: {
    minWidth: 44,
    height: 36,
    paddingHorizontal: 12,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(16,21,31,0.65)',
  },
  toolOn: { backgroundColor: '#FFFFFF' },
  toolLabel: { color: '#fff', fontWeight: 600 },
  toolLabelOn: { color: '#10151F' },
});
