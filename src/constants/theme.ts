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
    background: '#EFF2F7',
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
    cardBorder: 'rgba(60,80,120,0.07)',
    heroFrom: '#FFFFFF',
    heroTo: '#EAF5F6',
    glow: '#BFE3E4',
    accentLight: '#2BB8A8',
    /** Trainingsphasen (geprüft auf Unterscheidbarkeit bei Farbsehschwäche) */
    phaseBlue: '#3E63DD',
    phaseAmber: '#B7791F',
    phaseViolet: '#8E4EC6',
    phaseGreen: '#2B8A5B',
  },
  // Schieferblau statt Schwarz: dunkel, aber mit sichtbarer Tiefe (Grund → Karte → Bedienelement).
  dark: {
    text: '#F3F6FB',
    background: '#28334A',
    backgroundElement: '#35425D',
    backgroundSelected: '#445373',
    fill: 'rgba(160,180,220,0.16)',
    separator: 'rgba(170,190,225,0.18)',
    textSecondary: '#B9C4D8',
    accent: '#45CDBC',
    chart: '#1FA898',
    accentText: '#74DDD0',
    onAccent: '#04231F',
    accentSoft: '#2B5560',
    danger: '#FF8078',
    warning: '#FFD479',
    warningSoft: '#4E4433',
    protein: '#5694EE',
    carbs: '#C98A1E',
    fat: '#B078EB',
    track: 'rgba(160,180,220,0.2)',
    /** feine Kante der Karten */
    cardBorder: 'rgba(190,208,240,0.1)',
    /** Verlauf der großen Übersichtskarte (oben links → unten rechts) */
    heroFrom: '#466596',
    heroTo: '#344565',
    /** Lichtschein hinter dem Seitenkopf */
    glow: '#4F83A8',
    /** helles Ende des Ring-Verlaufs */
    accentLight: '#8BEBD9',
    phaseBlue: '#5694EE',
    phaseAmber: '#C98A1E',
    phaseViolet: '#B078EB',
    phaseGreen: '#35A574',
  },
  // Nacht: fast schwarz und neutral, Karten nur eine Stufe heller, Mint als einzige kräftige Farbe.
  night: {
    text: '#F2F4F7',
    background: '#12151C',
    backgroundElement: '#1D222C',
    backgroundSelected: '#2B323F',
    fill: 'rgba(150,165,195,0.15)',
    separator: 'rgba(160,175,205,0.16)',
    textSecondary: '#A0A9B8',
    accent: '#3ECFAE',
    chart: '#1FA898',
    accentText: '#6ADFC4',
    onAccent: '#04231B',
    accentSoft: '#173F3A',
    danger: '#FF7B73',
    warning: '#FFD479',
    warningSoft: '#3A3222',
    protein: '#5694EE',
    carbs: '#C98A1E',
    fat: '#B078EB',
    track: 'rgba(150,165,195,0.18)',
    cardBorder: 'rgba(180,195,225,0.07)',
    heroFrom: '#28323F',
    heroTo: '#1B2029',
    glow: '#1E4A4C',
    accentLight: '#8CF0D6',
    phaseBlue: '#5694EE',
    phaseAmber: '#C98A1E',
    phaseViolet: '#B078EB',
    phaseGreen: '#35A574',
  },
} as const;

/** light = Hell, dark = Schiefer, night = Nacht */
export type ThemeName = keyof typeof Colors;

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
