import {Platform} from 'react-native';

/**
 * Neat, formal editorial typography system tailored for the Indian Navy
 * INS Rajali Museum kiosk (100% offline-safe native stacks + clean web stacks).
 */
export const typography = {
  headingXL: 32,
  headingLG: 26,
  headingMD: 22,
  headingSM: 18,
  bodyLG: 18,
  bodyMD: 16,
  bodySM: 14,
  caption: 13,
  label: 12,
  fontWeightBold: '700' as const,
  fontWeightSemibold: '600' as const,
  fontWeightRegular: '400' as const,
  fontFamily: Platform.select({
    android: 'sans-serif',
    web: '"Plus Jakarta Sans", "Segoe UI", -apple-system, BlinkMacSystemFont, sans-serif',
    default: 'System',
  }) as string,
  fontSans: Platform.select({
    android: 'sans-serif',
    web: '"Plus Jakarta Sans", "Segoe UI", -apple-system, BlinkMacSystemFont, sans-serif',
    default: 'System',
  }) as string,
  fontSansMedium: Platform.select({
    android: 'sans-serif-medium',
    web: '"Plus Jakarta Sans", "Segoe UI", -apple-system, BlinkMacSystemFont, sans-serif',
    default: 'System',
  }) as string,
  fontSerif: Platform.select({
    android: 'serif',
    web: '"Playfair Display", Georgia, "Times New Roman", serif',
    default: 'serif',
  }) as string,
  fontMono: Platform.select({
    android: 'monospace',
    web: '"JetBrains Mono", "Consolas", "Courier New", monospace',
    default: 'monospace',
  }) as string,
} as const;

export const {
  headingXL,
  headingLG,
  headingMD,
  headingSM,
  bodyLG,
  bodyMD,
  bodySM,
  caption,
  label,
  fontWeightBold,
  fontWeightSemibold,
  fontWeightRegular,
  fontFamily,
  fontSans,
  fontSansMedium,
  fontSerif,
  fontMono,
} = typography;

export default typography;
