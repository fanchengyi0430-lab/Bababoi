/**
 * Bababoi's design tokens: cute, fluffy, pink first, with a handful of candy colours beside it
 * so the app is not one flat shade.
 * Every colour, gradient, font and corner radius used in the app comes from here,
 * so the whole look can be changed in this one file and light and dark stay in step.
 */

import { Platform } from 'react-native';

export const Colors = {
  light: {
    /** Deep plum: main text. */
    text: '#4A2B3A',
    textSecondary: '#7F5568',
    /** Solid stand-in for the page gradient where a gradient cannot be drawn (navigation transitions). */
    background: '#FFE3EC',
    /** Matches the bottom of the page gradient so the tab bar blends into the page. */
    tabBar: '#FFF1E2',
    /** Cards and panels. */
    backgroundElement: '#FFFBFD',
    /** Text inputs. */
    backgroundInput: '#FFFFFF',
    backgroundSelected: '#FFD3E2',
    border: '#FFC6DA',
    /** Raspberry: links, icons and the selected tab. Dark enough to read on pink. */
    accent: '#C2255C',
    accentSoft: '#FFD3E2',
    /** Text on top of the pink button gradient. */
    onAccent: '#4A1F33',
    danger: '#B3261E',
    success: '#2E7D5B',
    /** Soft pink glow under cards and buttons. */
    shadow: 'rgba(214, 51, 108, 0.16)',
    /** The translucent "clouds" floating on the page gradient: one butter, one lilac, one mint. */
    cloudButter: 'rgba(255, 224, 138, 0.42)',
    cloudLilac: 'rgba(204, 184, 255, 0.36)',
    cloudMint: 'rgba(160, 232, 200, 0.40)',
  },
  dark: {
    text: '#FFE9F1',
    textSecondary: '#DDB5C7',
    background: '#28151F',
    tabBar: '#1C1019',
    backgroundElement: '#3A2130',
    backgroundInput: '#2E1824',
    backgroundSelected: '#5A2A40',
    border: '#6B3A52',
    accent: '#FF9EC0',
    accentSoft: '#5A2A40',
    onAccent: '#3A1626',
    danger: '#FF8A80',
    success: '#8FD9B4',
    shadow: 'rgba(0, 0, 0, 0.35)',
    cloudButter: 'rgba(255, 214, 110, 0.07)',
    cloudLilac: 'rgba(190, 170, 255, 0.09)',
    cloudMint: 'rgba(140, 225, 190, 0.07)',
  },
} as const;

export type ThemeColor = keyof typeof Colors.light & keyof typeof Colors.dark;

/**
 * The candy colours that sit beside pink. Each has a pale `soft` shade (badge and chip
 * backgrounds) and a `strong` shade dark enough to read on it (the icon or text inside).
 * Each part of the app has its own: see `PillarTint` below.
 */
export const Accents = {
  light: {
    pink: { soft: '#FFD3E2', strong: '#C2255C' },
    lilac: { soft: '#E6DCFF', strong: '#5A3FB0' },
    mint: { soft: '#CDF3E0', strong: '#1F7A55' },
    butter: { soft: '#FFEDB8', strong: '#8A5A00' },
    sky: { soft: '#D3E8FF', strong: '#2460B0' },
    peach: { soft: '#FFDCC7', strong: '#A8431A' },
  },
  dark: {
    pink: { soft: '#5A2A40', strong: '#FF9EC0' },
    lilac: { soft: '#3A2F5E', strong: '#C9B8FF' },
    mint: { soft: '#1F4636', strong: '#8FE0BC' },
    butter: { soft: '#4A3B14', strong: '#FFD97A' },
    sky: { soft: '#1F3A5A', strong: '#9CCBFF' },
    peach: { soft: '#55301F', strong: '#FFB695' },
  },
} as const;

export type AccentName = keyof typeof Accents.light;

/** Which candy colour belongs to which part of the app, so a colour always means the same thing. */
export const PillarTint = {
  home: 'pink',
  journal: 'lilac',
  todos: 'mint',
  projects: 'sky',
} as const satisfies Record<string, AccentName>;

/**
 * Colour stops for the gradients: the page background (top to bottom), the main button, and the
 * candy ring around a favourite.
 */
export const Gradients = {
  light: {
    // Pink at the top, easing into a warm cream at the bottom.
    background: ['#FFC9DD', '#FFE1EA', '#FFF1E2'],
    button: ['#FFA3C2', '#FF7FAC'],
    favourite: ['#FF8FB8', '#FFD27A', '#B9A4FF'],
  },
  dark: {
    background: ['#3A1D2D', '#28151F', '#1C1019'],
    button: ['#FF9CC0', '#F272A2'],
    favourite: ['#FF9CC0', '#FFD97A', '#C9B8FF'],
  },
} as const;

/**
 * Font families, loaded in the root layout. Each weight is its own family, so text styles
 * pick a family and never set `fontWeight` (which would fake-bold a custom font on Android).
 */
export const Fonts = {
  /** Fredoka: round and bubbly, for titles. */
  display: 'Fredoka_600SemiBold',
  displayMedium: 'Fredoka_500Medium',
  /** Nunito: soft rounded letters, for everything you read. */
  body: 'Nunito_500Medium',
  bodyBold: 'Nunito_700Bold',
} as const;

export const Spacing = {
  half: 2,
  one: 4,
  two: 8,
  three: 16,
  four: 24,
  five: 32,
  six: 64,
} as const;

/** Generous corners everywhere; buttons and inputs are fully rounded. */
export const Radius = {
  small: 14,
  medium: 20,
  large: 28,
  pill: 999,
} as const;

/** Space the native tab bar covers at the bottom of a tab screen. The web tab bar sits in the layout, so it needs none. */
export const BottomTabInset = Platform.select({ ios: 50, android: 80 }) ?? 0;

/** Screens are capped at this width so the app stays phone-shaped in a wide browser window. */
export const MaxContentWidth = 560;
