import { useSyncExternalStore } from 'react';
import { Appearance, Platform } from 'react-native';

import type { ThemeName } from '@/constants/theme';
import { getLocal, setLocal } from '@/data/local';
import { db } from '@/db/client';
import { useColorScheme } from '@/hooks/use-color-scheme';

/** Design der App; „system“ folgt Hell/Dunkel des Geräts. Gilt nur für dieses Gerät. */
export const DESIGNS = ['system', 'light', 'dark', 'night'] as const;
export type Design = (typeof DESIGNS)[number];

/** Im Web in localStorage, damit das Design schon vor dem ersten Bild feststeht (siehe scripts/pwa.mjs). */
const WEB_KEY = 'nt-design';

const parse = (value: string | null | undefined): Design => DESIGNS.find((d) => d === value) ?? 'system';

function readWeb(): Design {
  try {
    return parse(globalThis.localStorage?.getItem(WEB_KEY));
  } catch {
    return 'system'; // Speicher gesperrt (z. B. privater Modus)
  }
}

let current: Design = Platform.OS === 'web' ? readWeb() : 'system';
const listeners = new Set<() => void>();

function apply(design: Design) {
  current = design;
  // Systemelemente (Tastatur, Dialoge) passend umschalten; im Web übernimmt das global.css
  if (Platform.OS !== 'web') {
    Appearance.setColorScheme(design === 'system' ? 'unspecified' : design === 'light' ? 'light' : 'dark');
  }
  listeners.forEach((l) => l());
}

/** iOS/Android: gespeichertes Design übernehmen, sobald die Datenbank offen ist. */
export function loadDesign(): void {
  if (Platform.OS !== 'web') apply(parse(getLocal(db, 'design')));
}

export function setDesign(design: Design): void {
  if (Platform.OS === 'web') {
    try {
      globalThis.localStorage?.setItem(WEB_KEY, design);
    } catch {
      // gilt dann nur bis zum Schließen
    }
  } else setLocal(db, 'design', design);
  apply(design);
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

export const useDesign = (): Design =>
  useSyncExternalStore(
    subscribe,
    () => current,
    () => 'system',
  );

/** Tatsächlich verwendete Farbwelt. */
export function useThemeName(): ThemeName {
  const design = useDesign();
  const scheme = useColorScheme();
  if (design !== 'system') return design;
  return scheme === 'dark' ? 'dark' : 'light';
}
