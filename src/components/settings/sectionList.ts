// Settings sections, importable from the server route (Settings.tsx is a client module).
export const SECTIONS = [
  'appearance',
  'language',
  'notifications',
  'calendar',
  'install',
  'help',
  'privacy',
] as const;
export type Section = (typeof SECTIONS)[number];
