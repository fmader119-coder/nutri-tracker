/**
 * Web (Safari auf dem iPhone hat keinen eingebauten BarcodeDetector): expo-camera nutzt dann
 * den Polyfill „barcode-detector“ (ZXing als WebAssembly). Standardmäßig würde der die
 * WASM-Datei von einem CDN laden – wir liefern sie selbst aus, damit der Scanner offline
 * funktioniert und keine Anfrage an Dritte geht.
 */
import { Asset } from 'expo-asset';
import { setZXingModuleOverrides } from 'barcode-detector';

let done = false;

export function prepareBarcodeEngine(): void {
  if (done) return;
  done = true;
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const wasmUrl = Asset.fromModule(require('zxing-wasm/reader/zxing_reader.wasm')).uri;
  setZXingModuleOverrides({
    locateFile: (path: string, prefix: string) => (path.endsWith('.wasm') ? wasmUrl : prefix + path),
  });
}
