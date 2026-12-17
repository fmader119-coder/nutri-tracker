/**
 * UUIDv7: zeitlich sortierbare IDs, die offline auf jedem Gerät erzeugt werden
 * können (keine Kollisionen beim späteren Cloud-Sync, gute Index-Lokalität).
 */
export type RandomBytes = (n: number) => Uint8Array;

const defaultRandom: RandomBytes = (n) => {
  const bytes = new Uint8Array(n);
  globalThis.crypto.getRandomValues(bytes);
  return bytes;
};

export function uuidv7(now: number = Date.now(), random: RandomBytes = defaultRandom): string {
  const bytes = new Uint8Array(16);
  const rand = random(10);
  // 48 bit Unix-Zeit in ms (big endian)
  let ts = now;
  for (let i = 5; i >= 0; i--) {
    bytes[i] = ts % 256;
    ts = Math.floor(ts / 256);
  }
  bytes.set(rand, 6);
  bytes[6] = (bytes[6] & 0x0f) | 0x70; // Version 7
  bytes[8] = (bytes[8] & 0x3f) | 0x80; // Variante RFC 9562
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
