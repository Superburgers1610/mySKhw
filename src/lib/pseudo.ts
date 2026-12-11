// Pseudo-locale: English with accented letters and ~35% extra length, to catch clipped or
// hard-coded text. ICU arguments ({count}, plural branches) and rich-text tags stay intact.
const ACCENTS: Record<string, string> = {
  a: 'á',
  e: 'é',
  i: 'í',
  o: 'ö',
  u: 'ü',
  c: 'ç',
  n: 'ñ',
  y: 'ý',
  A: 'Å',
  E: 'É',
  I: 'Î',
  O: 'Ø',
  U: 'Ü',
  C: 'Ç',
  N: 'Ñ',
  Y: 'Ý',
};

export function pseudoText(text: string): string {
  let depth = 0;
  let tag = false;
  let out = '';
  for (const ch of text) {
    if (ch === '{') depth++;
    if (ch === '}') depth--;
    if (ch === '<') tag = true;
    out += depth === 0 && !tag ? (ACCENTS[ch] ?? ch) : ch;
    if (ch === '>') tag = false;
  }
  return `⟦${out}${'·'.repeat(Math.ceil(text.length * 0.35))}⟧`;
}

type Messages = { [key: string]: string | Messages };

export const pseudoMessages = (m: Messages): Messages =>
  Object.fromEntries(
    Object.entries(m).map(([k, v]) => [
      k,
      typeof v === 'string' ? pseudoText(v) : pseudoMessages(v),
    ]),
  );
