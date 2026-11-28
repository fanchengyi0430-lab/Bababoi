/**
 * Bababoi's design tokens: warm, minimal, clean.
 * Every colour used in the app comes from here so light and dark stay in step.
 */

import '@/global.css';

import { Platform } from 'react-native';

export const Colors = {
  light: {
    text: '#2B2420',
    textSecondary: '#736860',
    background: '#FBF7F2',
    backgroundElement: '#F3ECE3',
    backgroundSelected: '#E9DFD2',
    border: '#E6DCCF',
    accent: '#B5583C',
    onAccent: '#FFFFFF',
    accentSoft: '#F6E3DA',
    danger: '#A93F35',
    success: '#55785A',
  },
  dark: {
    text: '#F5EEE6',
    textSecondary: '#B3A698',
    background: '#191513',
    backgroundElement: '#25201C',
    backgroundSelected: '#332C26',
    border: '#3A322B',
    accent: '#E08A6C',
    onAccent: '#1E1410',
    accentSoft: '#3B2820',
    danger: '#E5857B',
    success: '#9DBB9F',
  },
} as const;

export type ThemeColor = keyof typeof Colors.light & keyof typeof Colors.dark;

export const Fonts = Platform.select({
  ios: {
    sans: 'system-ui',
    serif: 'ui-serif',
    rounded: 'ui-rounded',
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

export const Radius = {
  small: 10,
  medium: 14,
  large: 20,
  pill: 999,
} as const;

/** Space the native tab bar covers at the bottom of a tab screen. The web tab bar sits in the layout, so it needs none. */
export const BottomTabInset = Platform.select({ ios: 50, android: 80 }) ?? 0;

/** Screens are capped at this width so the app stays phone-shaped in a wide browser window. */
export const MaxContentWidth = 560;
