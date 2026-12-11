// i18n:check: fails if th.json is missing keys from en.json or has extra ones, or if any message
// contains an em dash.
// Parity only; "unused key" detection can come when the message files grow.
import { readFileSync } from 'node:fs';

type Tree = { [key: string]: string | Tree };

const load = (locale: string): Tree =>
  JSON.parse(readFileSync(new URL(`../messages/${locale}.json`, import.meta.url), 'utf8'));

const keys = (tree: Tree, prefix = ''): string[] =>
  Object.entries(tree).flatMap(([k, v]) =>
    typeof v === 'string' ? [prefix + k] : keys(v, `${prefix}${k}.`),
  );

const en = new Set(keys(load('en')));
const th = new Set(keys(load('th')));
const missing = [...en].filter((k) => !th.has(k));
const extra = [...th].filter((k) => !en.has(k));

// No em dashes in UI copy.
const values = (tree: Tree, prefix = ''): [string, string][] =>
  Object.entries(tree).flatMap(([k, v]) =>
    typeof v === 'string' ? [[prefix + k, v] as [string, string]] : values(v, `${prefix}${k}.`),
  );
const emDashes = (['en', 'th'] as const).flatMap((locale) =>
  values(load(locale))
    .filter(([, v]) => v.includes('—'))
    .map(([k]) => `${locale}: ${k}`),
);

if (missing.length || extra.length || emDashes.length) {
  if (missing.length) console.error(`Missing in th.json:\n  ${missing.join('\n  ')}`);
  if (extra.length) console.error(`Not in en.json:\n  ${extra.join('\n  ')}`);
  if (emDashes.length) console.error(`Em dash in UI copy:\n  ${emDashes.join('\n  ')}`);
  process.exit(1);
}
console.log(`i18n:check OK — ${en.size} keys in en and th.`);
