import { useMemo, type PropsWithChildren } from 'react';
import { Platform } from 'react-native';
import { SafeAreaInsetsContext, useSafeAreaInsets } from 'react-native-safe-area-context';

/** So weit reicht die Unschärfe von iOS unter die Statusleiste (auf dem iPhone gemessen). */
const IOS_BLUR = 28;

/** Auf dem iPhone vom Home-Bildschirm gestartet? (`standalone` kennt nur Safari auf iOS.) */
const isHomeScreenApp =
  Platform.OS === 'web' &&
  typeof navigator !== 'undefined' &&
  (navigator as Navigator & { standalone?: boolean }).standalone === true;

/**
 * iOS setzt Home-Bildschirm-Apps unter die Statusleiste, zeichnet aber auch noch ein Stück darunter unscharf.
 * Abschalten lässt sich das nicht zuverlässig; deshalb beginnen alle Seiten erst unter der Unschärfe.
 * (Die Einrückung kommt nicht aus `insets.top`: Expo Router meldet im Web immer 0.)
 */
export function ClearTop({ children }: PropsWithChildren) {
  const insets = useSafeAreaInsets();
  const extra = isHomeScreenApp ? IOS_BLUR : 0;
  const value = useMemo(() => ({ ...insets, top: insets.top + extra }), [insets, extra]);
  return <SafeAreaInsetsContext.Provider value={value}>{children}</SafeAreaInsetsContext.Provider>;
}
