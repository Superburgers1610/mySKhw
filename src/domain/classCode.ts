// Class codes: 6 characters, uppercase letters and digits, without the look-alikes 0 O 1 I L.

export const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const CODE_LENGTH = 6;
const LOOK_ALIKES = /[0O1IL]/i;
const VALID = new RegExp(`^[${CODE_ALPHABET}]{${CODE_LENGTH}}$`);

/** Uppercases, strips spaces, dashes and anything outside the alphabet; max 6. `k7q-4mx` → `K7Q4MX`. */
export function normalizeCode(input: string): string {
  return [...input.toUpperCase()]
    .filter((ch) => CODE_ALPHABET.includes(ch))
    .join('')
    .slice(0, CODE_LENGTH);
}

/** True when the input contains a character codes never have, so the UI can show the hint. */
export const hasLookAlike = (input: string): boolean => LOOK_ALIKES.test(input);

export const isValidCode = (code: string): boolean => VALID.test(code);

/** Display form, two groups of three: `K7Q4MX` → `K7Q 4MX`. */
export const formatCode = (code: string): string =>
  code.length > 3 ? `${code.slice(0, 3)} ${code.slice(3)}` : code;

/** A code not in `existing`. `random` returns [0, 1) and is injected so tests are deterministic. */
export function generateClassCode(existing: ReadonlySet<string>, random: () => number): string {
  // 31^6 ≈ 887M codes, so this loop almost never repeats.
  for (;;) {
    let code = '';
    for (let i = 0; i < CODE_LENGTH; i++) {
      code += CODE_ALPHABET[Math.floor(random() * CODE_ALPHABET.length)];
    }
    if (!existing.has(code)) return code;
  }
}
