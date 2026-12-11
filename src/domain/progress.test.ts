import { describe, expect, it } from 'vitest';
import { classProgress, completersByAssignment, eligibleUserIds } from './progress';
import { completion, member } from './testFixtures';

describe('progress', () => {
  const eligible = eligibleUserIds(
    [
      member('a'),
      member('b', 'STUDENT_MANAGER'),
      member('c'),
      member('t', 'TEACHER'),
      member('x', 'STUDENT', 'c2'),
    ],
    'c1',
  );

  it('denominator = students + managers of that class', () => {
    expect([...eligible].sort()).toEqual(['a', 'b', 'c']);
  });

  it('returns only count, eligible and a rounded percent', () => {
    const p = classProgress([{ userId: 'a' }, { userId: 'b' }], eligible);
    expect(p).toEqual({ count: 2, eligible: 3, percent: 67 });
    expect(Object.keys(p).sort()).toEqual(['count', 'eligible', 'percent']);
  });

  it('ignores teachers, non-members and duplicates', () => {
    expect(
      classProgress([{ userId: 't' }, { userId: 'x' }, { userId: 'a' }, { userId: 'a' }], eligible)
        .count,
    ).toBe(1);
  });

  it('handles an empty class', () => {
    expect(classProgress([], new Set())).toEqual({ count: 0, eligible: 0, percent: 0 });
  });

  it('indexes completers by assignment', () => {
    const map = completersByAssignment([
      completion('h1', 'a'),
      completion('h1', 'b'),
      completion('h2', 'a'),
    ]);
    expect([...map.get('h1')!]).toEqual(['a', 'b']);
    expect(map.get('h3')).toBeUndefined();
  });
});
