import { describe, expect, it } from 'vitest';
import { nextSubjectColor, SUBJECT_PALETTE } from './subjects';

describe('nextSubjectColor', () => {
  it('gives PE and Art the neutral color', () => {
    expect(nextSubjectColor(' PE ', new Set())).toBe('neutral');
    expect(nextSubjectColor('Art', new Set())).toBe('neutral');
  });

  it('takes the first free slot, then neutral when all are used', () => {
    expect(nextSubjectColor('Math', new Set())).toBe('blue');
    expect(nextSubjectColor('Math', new Set(['blue', 'teal']))).toBe('green');
    expect(nextSubjectColor('Math', new Set(SUBJECT_PALETTE))).toBe('neutral');
  });
});
