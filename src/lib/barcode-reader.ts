/**
 * Barcode-Erkennung im Web mit ZXing (WebAssembly). Die WASM-Datei wird mit der App ausgeliefert:
 * funktioniert offline, keine Anfrage an Dritte.
 */
import { Asset } from 'expo-asset';
import { prepareZXingModule, readBarcodes, type ReaderOptions } from 'zxing-wasm/reader';

import type { ScannedFormat } from '@/domain/barcode';

export interface BarcodeHit {
  code: string;
  format: ScannedFormat;
}

const FORMATS: Record<string, ScannedFormat> = { EAN13: 'ean13', EAN8: 'ean8', UPCA: 'upc_a', UPCE: 'upc_e' };
const OPTIONS: ReaderOptions = { formats: ['EAN13', 'EAN8', 'UPCA', 'UPCE'], tryHarder: true, maxNumberOfSymbols: 1 };

let prepared: Promise<unknown> | null = null;

export function prepareBarcodeReader(): Promise<unknown> {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const wasmUrl = () => Asset.fromModule(require('zxing-wasm/reader/zxing_reader.wasm')).uri;
  prepared ??= Promise.resolve(
    prepareZXingModule({
      overrides: { locateFile: (path: string, prefix: string) => (path.endsWith('.wasm') ? wasmUrl() : prefix + path) },
      fireImmediately: true,
    }),
  ).catch((e) => {
    prepared = null;
    throw e;
  });
  return prepared;
}

/** `thorough`: zusätzlich gedreht und verkleinert suchen (langsamer, z. B. für Fotos). */
export async function readBarcode(image: ImageData, thorough: boolean): Promise<BarcodeHit | null> {
  await prepareBarcodeReader();
  const [hit] = await readBarcodes(image, {
    ...OPTIONS,
    tryRotate: thorough,
    tryDownscale: thorough,
    tryInvert: false,
  });
  return hit?.isValid ? { code: hit.text, format: FORMATS[hit.format] ?? 'unknown' } : null;
}

/** Barcode aus einem Foto; das Bild bleibt auf dem Gerät. */
export async function readBarcodeFromFile(file: Blob): Promise<BarcodeHit | null> {
  const bitmap = await createImageBitmap(file);
  try {
    // Erst in guter Auflösung, dann kleiner (hilft bei unscharfen oder sehr großen Fotos)
    for (const max of [2400, 1200, 700]) {
      const k = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(bitmap.width * k);
      canvas.height = Math.round(bitmap.height * k);
      const ctx = canvas.getContext('2d')!;
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const hit = await readBarcode(ctx.getImageData(0, 0, canvas.width, canvas.height), true);
      if (hit) return hit;
    }
    return null;
  } finally {
    bitmap.close();
  }
}
