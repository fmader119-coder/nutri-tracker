import { Colors } from '@/constants/theme';
import { useThemeName } from '@/hooks/use-design';

/** Farben des gewählten Designs. */
export const useTheme = () => Colors[useThemeName()];
