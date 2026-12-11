import { describe, expect, it } from 'vitest';
import {
  CODE_ALPHABET,
  formatCode,
  generateClassCode,
  hasLookAlike,
  isValidCode,
  normalizeCode,
} from './classCode';

describe('class codes', () => {
  it('alphabet has 31 characters and no look-alikes', () => {
    expect(CODE_ALPHABET).toHaveLength(31);
    expect(CODE_ALPHABET).not.toMatch(/[0O1IL]/);
  });

  it.each([
    ['k7q-4mx', 'K7Q4MX'],
    ['K7Q 4MX', 'K7Q4MX'],
    ['  k7q4mxZZZ', 'K7Q4MX'],
    ['h3rt9b', 'H3RT9B'],
    ['', ''],
    ['K0Q', 'KQ'], // look-alikes are dropped (the UI shows the hint)
  ])('normalizes %j → %j', (input, expected) => {
    expect(normalizeCode(input)).toBe(expected);
  });

  it.each(['O', '0', 'I', '1', 'L', 'l', 'o', 'i', 'K7Q-4M0'])(
    'flags look-alike in %j',
    (input) => {
      expect(hasLookAlike(input)).toBe(true);
    },
  );

  it('does not flag clean input', () => {
    expect(hasLookAlike('k7q-4mx')).toBe(false);
  });

  it('validates exactly 6 alphabet characters', () => {
    expect(isValidCode('K7Q4MX')).toBe(true);
    expect(isValidCode('K7Q4M')).toBe(false);
    expect(isValidCode('K7Q4MO')).toBe(false);
    expect(isValidCode('k7q4mx')).toBe(false);
  });

  it('displays as two groups of three', () => {
    expect(formatCode('K7Q4MX')).toBe('K7Q 4MX');
    expect(formatCode('K7Q')).toBe('K7Q');
  });

  it('generates valid codes that avoid existing ones', () => {
    // A random source that first produces 'AAAAAA', then 'BBBBBB'.
    const seq = [...Array(6).fill(0), ...Array(6).fill(1 / 31)];
    let i = 0;
    const random = () => seq[i++] ?? 0.5;
    expect(generateClassCode(new Set(['AAAAAA']), random)).toBe('BBBBBB');

    for (let n = 0; n < 200; n++)
      expect(isValidCode(generateClassCode(new Set(), Math.random))).toBe(true);
  });
});
