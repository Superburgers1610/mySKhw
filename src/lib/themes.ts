/**
 * The themes. Each is a light or a dark theme; people keep one of each, and the mode (Light,
 * Dark, System) picks which one shows.
 * The colors are `[data-palette='<id>']` blocks in globals.css (Classic and Graphite are the bases);
 * names are the `themes.<id>` messages. Order here is the order in the picker.
 */
export const LIGHT_THEMES = [
  'classic',
  'paper',
  'high-contrast',
  'school',
  'cotton-candy',
  'sakura',
  'ocean',
  'mint',
  'sky',
  'lavender',
  'sunset',
  'sand',
  'graphite-light',
  'mist',
  'blush',
  'sage',
  'butter',
  'lilac-haze',
  'seafoam',
  'peach',
  'cloud',
  'dusty-blue',
  'dusty-rose',
] as const;

export const DARK_THEMES = [
  'graphite',
  'black',
  'dim',
  'school-dark',
  'navy',
  'midnight',
  'royal-blue',
  'layers',
  'island',
  'charcoal',
  'deep-navy',
  'nord',
  'forest',
  'indigo-night',
  'plum-night',
  'mocha',
  'dusk',
  'fog',
  'moss',
  'rosewood',
  'pastel-night',
] as const;

export type LightTheme = (typeof LIGHT_THEMES)[number];
export type DarkTheme = (typeof DARK_THEMES)[number];
export type ThemeId = LightTheme | DarkTheme;

export const DEFAULT_LIGHT: LightTheme = 'classic';
export const DEFAULT_DARK: DarkTheme = 'graphite';

/**
 * Maps the old accent presets (removed) to the nearest light and dark theme, so saved colors
 * don't jump back to blue. School keeps the defaults.
 */
export const FROM_ACCENT: Record<string, [LightTheme, DarkTheme]> = {
  indigo: ['lavender', 'indigo-night'],
  teal: ['ocean', 'forest'],
  graphite: ['graphite-light', 'graphite'],
};
