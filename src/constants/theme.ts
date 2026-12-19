/**
 * Below are the colors that are used in the app. The colors are defined in the light and dark mode.
 * There are many other ways to style your app. For example, [Nativewind](https://www.nativewind.dev/), [Tamagui](https://tamagui.dev/), [unistyles](https://unistyl.es/), etc.
 */

import '@/global.css';

import { Platform } from 'react-native';

export const Colors = {
  // Angelehnt an Apples gruppierte Systemfarben: grauer Grund, weiße Karten, Füllfarben mit Transparenz.
  light: {
    text: '#000000',
    background: '#F2F2F7',
    backgroundElement: '#FFFFFF',
    backgroundSelected: '#E5E5EA',
    fill: 'rgba(118,118,128,0.12)',
    separator: 'rgba(60,60,67,0.18)',
    textSecondary: '#6C6C70',
    accent: '#0D9488',
    /** Datenfarbe für Diagramme (geprüft: 3:1 zur Karte, Helligkeitsband) */
    chart: '#0D9488',
    accentText: '#0F766E',
    onAccent: '#FFFFFF',
    accentSoft: '#DDF5F1',
    danger: '#D70015',
    warning: '#A15C00',
    warningSoft: '#FFF4DB',
    protein: '#3E63DD',
    carbs: '#E2A336',
    fat: '#8E4EC6',
    track: 'rgba(118,118,128,0.16)',
  },
  dark: {
    text: '#FFFFFF',
    background: '#000000',
    backgroundElement: '#1C1C1E',
    backgroundSelected: '#2C2C2E',
    fill: 'rgba(118,118,128,0.24)',
    separator: 'rgba(84,84,88,0.6)',
    textSecondary: '#98989F',
    accent: '#2DD4BF',
    chart: '#0FA899',
    accentText: '#5EEAD4',
    onAccent: '#00201C',
    accentSoft: '#11332F',
    danger: '#FF6961',
    warning: '#FFD60A',
    warningSoft: '#3A2E05',
    protein: '#7B96FF',
    carbs: '#F5C04D',
    fat: '#BF8CF0',
    track: 'rgba(118,118,128,0.32)',
  },
} as const;

export type ThemeColor = keyof typeof Colors.light & keyof typeof Colors.dark;

export const Fonts = Platform.select({
  ios: {
    /** iOS `UIFontDescriptorSystemDesignDefault` */
    sans: 'system-ui',
    /** iOS `UIFontDescriptorSystemDesignSerif` */
    serif: 'ui-serif',
    /** iOS `UIFontDescriptorSystemDesignRounded` */
    rounded: 'ui-rounded',
    /** iOS `UIFontDescriptorSystemDesignMonospaced` */
    mono: 'ui-monospace',
  },
  default: {
    sans: 'normal',
    serif: 'serif',
    rounded: 'normal',
    mono: 'monospace',
  },
  web: {
    sans: 'var(--font-display)',
    serif: 'var(--font-serif)',
    rounded: 'var(--font-rounded)',
    mono: 'var(--font-mono)',
  },
});

export const Spacing = {
  half: 2,
  one: 4,
  two: 8,
  three: 16,
  four: 24,
  five: 32,
  six: 64,
} as const;

export const BottomTabInset = Platform.select({ ios: 50, android: 80 }) ?? 0;
export const MaxContentWidth = 640;
/** Platz unter dem Inhalt, damit die schwebende Tab-Leiste nichts verdeckt. */
export const TabBarClearance = 128;
