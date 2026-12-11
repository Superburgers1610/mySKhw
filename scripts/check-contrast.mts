// contrast:check: every color pair the UI uses must meet WCAG AA in light and dark and in every
// theme (src/lib/themes.ts), plus a hue gap that keeps pink from reading as an error.
// Reads the real tokens: globals.css theme blocks, and the school blue / fill / pink from brand.ts.
// Run it after any color change.
import { readFileSync } from 'node:fs';
import { SCHOOL_COLORS } from '../src/lib/brand.ts';
import { DARK_THEMES, DEFAULT_DARK, DEFAULT_LIGHT, LIGHT_THEMES } from '../src/lib/themes.ts';

const css = readFileSync(new URL('../src/app/globals.css', import.meta.url), 'utf8');

/** `--name: #hex` pairs inside the first block whose selector is exactly `selector`. */
function block(selector: string): Record<string, string> {
  const start = css.indexOf(`${selector} {`);
  if (start < 0) throw new Error(`No CSS block for ${selector}`);
  const body = css.slice(start, css.indexOf('}', start));
  return Object.fromEntries(
    [...body.matchAll(/--([\w-]+):\s*(#[0-9a-f]{6})\b/gi)].map((m) => [m[1]!, m[2]!.toLowerCase()]),
  );
}

const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
const lum = (h: string) => {
  const [r, g, b] = rgb(h).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
};
const ratio = (a: string, b: string) => {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
};
const hue = (h: string) => {
  const [r, g, b] = rgb(h) as [number, number, number];
  const max = Math.max(r, g, b);
  const d = max - Math.min(r, g, b);
  if (!d) return 0;
  const x = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return (x * 60 + 360) % 360;
};
const hueGap = (a: string, b: string) => {
  const d = Math.abs(hue(a) - hue(b));
  return Math.min(d, 360 - d);
};

const light = block(":root,\n[data-theme='light'],\n[data-theme='light'] .no-palette");
const dark = { ...light, ...block("[data-theme='dark'],\n[data-theme='dark'] .no-palette") };
const WHITE = '#ffffff';
const school = {
  light: { accent: SCHOOL_COLORS.blue.light, pink: SCHOOL_COLORS.pink.light },
  dark: { accent: SCHOOL_COLORS.blue.dark, pink: SCHOOL_COLORS.pink.dark },
};
const fill = SCHOOL_COLORS.fill.to.toLowerCase();

// Every theme over its mode's base; the bases' var(--school-*) tokens resolve from brand.ts.
const themes = Object.fromEntries(
  [
    ...LIGHT_THEMES.map((id) => [id, 'light'] as const),
    ...DARK_THEMES.map((id) => [id, 'dark'] as const),
  ].map(([id, mode]) => {
    const base = mode === 'light' ? light : dark;
    const own = id === DEFAULT_LIGHT || id === DEFAULT_DARK ? {} : block(`[data-palette='${id}']`);
    const t: Record<string, string> = {
      accent: school[mode].accent,
      'fill-to': fill,
      ...base,
      ...own,
    };
    t['sel-fill'] ??= t['fill-to']!;
    t['sel-fg'] ??= WHITE;
    t['band-today'] ??= SCHOOL_COLORS.pink.dark.toLowerCase();
    return [id, { t, pink: school[mode].pink.toLowerCase() }];
  }),
);

let failures = 0;
// No rounding: a pair passes only if the exact ratio reaches the minimum.
const check = (label: string, value: number, min: number, unit = ':1') => {
  const ok = value >= min;
  if (!ok) failures++;
  if (!ok || process.argv.includes('--verbose'))
    console.log(
      `${ok ? 'ok  ' : 'FAIL'} ${value.toFixed(3).padStart(7)}${unit} (min ${min})  ${label}`,
    );
};

for (const [name, { t, pink }] of Object.entries(themes)) {
  const surfaces = { ground: t.ground!, surface: t.surface!, 'surface-2': t['surface-2']! };

  // Text and status on every surface.
  for (const [sName, s] of Object.entries(surfaces)) {
    for (const fg of ['ink', 'text-2', 'danger', 'warn', 'success'])
      check(`${name}: ${fg} on ${sName}`, ratio(t[fg]!, s), 4.5);
    check(`${name}: pink text on ${sName}`, ratio(pink, s), 4.5);
  }
  // Control boundaries (WCAG 1.4.11) against the surface they sit on.
  check(`${name}: field-border vs surface`, ratio(t['field-border']!, t.surface!), 3);
  check(
    `${name}: control-border (checkbox) vs surface`,
    ratio(t['control-border']!, t.surface!),
    3,
  );
  check(`${name}: switch-border vs surface`, ratio(t['switch-border']!, t.surface!), 3);
  // Soft tints and tags.
  check(`${name}: pink on pink-soft`, ratio(pink, t['pink-soft']!), 4.5);
  check(`${name}: ink on pink-soft`, ratio(t.ink!, t['pink-soft']!), 4.5);
  check(`${name}: big-fg on big-bg ("Big task")`, ratio(t['big-fg']!, t['big-bg']!), 4.5);
  check(`${name}: danger on danger-soft`, ratio(t.danger!, t['danger-soft']!), 4.5);
  check(`${name}: toast text`, ratio(t['toast-fg']!, t['toast-bg']!), 4.5);
  // Pink must never read as an error.
  check(`${name}: pink vs danger hue gap`, hueGap(pink, t.danger!), 40, '°');
  check(`${name}: danger vs warn hue gap`, hueGap(t.danger!, t.warn!), 20, '°');

  // The band (one flat navy): text, secondary text, the amber Heavy numeral, errors and today's
  // pink date on it.
  for (const fg of ['band-ink', 'band-text-2', 'band-heavy', 'band-danger', 'band-today'])
    check(`${name}: ${fg} on band`, ratio(t[fg]!, t['band-mid']!), 4.5);

  // The accent (links, the selected nav item), filled controls and the selected day.
  for (const [sName, s] of Object.entries(surfaces))
    check(`${name}: accent text on ${sName}`, ratio(t.accent!, s), 4.5);
  check(`${name}: accent text on accent-soft`, ratio(t.accent!, t['accent-soft']!), 4.5);
  check(`${name}: ink on accent-soft`, ratio(t.ink!, t['accent-soft']!), 4.5);
  check(`${name}: white on fill`, ratio(WHITE, t['fill-to']!), 4.5);
  check(`${name}: selected day text`, ratio(t['sel-fg']!, t['sel-fill']!), 4.5);

  // Subject colors are text (on the subject name): AA on the card surface.
  for (const [k, v] of Object.entries(t))
    if (k.startsWith('subject-')) check(`${name}: ${k} text on surface`, ratio(v, t.surface!), 4.5);
}

if (failures) {
  console.error(
    `contrast:check FAILED — ${failures} pair(s) below WCAG AA. Run with --verbose for all.`,
  );
  process.exit(1);
}
console.log(
  `contrast:check OK — every pair meets WCAG AA in all ${Object.keys(themes).length} themes.`,
);
