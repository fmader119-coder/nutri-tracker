/**
 * Barcode-Normalisierung (GTIN) für die Produktsuche.
 *
 * Gespeichert und nachgeschlagen wird immer die normalisierte Form:
 * - EAN-13 bleibt EAN-13
 * - UPC-A (12 Stellen) → EAN-13 mit führender 0 (so speichert auch Open Food Facts)
 * - UPC-E (8 Stellen, nur wenn der Scanner das Format meldet) → UPC-A → EAN-13
 * - EAN-8 bleibt EAN-8
 * - GTIN-14 mit führender 0 → EAN-13
 */

export type ScannedFormat = 'ean13' | 'ean8' | 'upc_a' | 'upc_e' | 'unknown';

export type BarcodeResult = { ok: true; code: string } | { ok: false; reason: 'format' | 'checksum' };

/** GS1-Prüfziffer über alle Stellen außer der letzten. */
export function gtinCheckDigit(body: string): number {
  let sum = 0;
  for (let i = 0; i < body.length; i++) {
    const digit = body.charCodeAt(body.length - 1 - i) - 48;
    sum += digit * (i % 2 === 0 ? 3 : 1);
  }
  return (10 - (sum % 10)) % 10;
}

export function hasValidCheckDigit(code: string): boolean {
  if (!/^\d{8,14}$/.test(code)) return false;
  return gtinCheckDigit(code.slice(0, -1)) === Number(code.at(-1));
}

/** UPC-E (8 Stellen inkl. Zahlensystem und Prüfziffer) → UPC-A (12 Stellen). */
export function expandUpcE(upce: string): string | null {
  if (!/^[01]\d{7}$/.test(upce)) return null;
  const ns = upce[0];
  const d = upce.slice(1, 7);
  const check = upce[7];
  const last = Number(d[5]);
  let body: string;
  if (last <= 2) body = `${d[0]}${d[1]}${d[5]}0000${d[2]}${d[3]}${d[4]}`;
  else if (last === 3) body = `${d[0]}${d[1]}${d[2]}00000${d[3]}${d[4]}`;
  else if (last === 4) body = `${d[0]}${d[1]}${d[2]}${d[3]}00000${d[4]}`;
  else body = `${d[0]}${d[1]}${d[2]}${d[3]}${d[4]}0000${d[5]}`;
  return `${ns}${body}${check}`;
}

export function normalizeBarcode(raw: string, format: ScannedFormat = 'unknown'): BarcodeResult {
  let code = raw.replace(/[\s-]/g, '');
  if (!/^\d+$/.test(code)) return { ok: false, reason: 'format' };

  if (format === 'upc_e' && code.length === 8) {
    const upca = expandUpcE(code);
    if (!upca) return { ok: false, reason: 'format' };
    code = upca;
  }
  if (code.length === 14 && code.startsWith('0')) code = code.slice(1);
  if (code.length === 12) code = `0${code}`;
  if (code.length !== 8 && code.length !== 13 && code.length !== 14) return { ok: false, reason: 'format' };
  if (!hasValidCheckDigit(code)) return { ok: false, reason: 'checksum' };
  return { ok: true, code };
}
