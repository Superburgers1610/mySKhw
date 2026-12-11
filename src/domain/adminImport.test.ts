import { describe, expect, it } from 'vitest';
import { missingClasses, parseClassList } from './adminImport';

const CLASSES = [
  { id: 'c1', name: 'M.1/1', archived: false },
  { id: 'c2', name: 'M.1/2', archived: false },
  { id: 'old', name: 'M.1/3', archived: true },
  { id: 'd1', name: 'Twin', archived: false },
  { id: 'd2', name: 'twin', archived: false },
];

describe('class lists', () => {
  it('keeps a mistyped first row but skips a header line', () => {
    const rows = parseClassList('nina.p.school.ac.th, M.1/1, student', CLASSES);
    expect(rows.map((r) => [r.line, r.problem])).toEqual([[1, 'email']]);
    expect(parseClassList('email, class, role', CLASSES)).toEqual([]);
  });

  it('reads a spreadsheet paste with a header, in English and Thai role words', () => {
    const rows = parseClassList(
      'Email\tClass\tRole\n' +
        'S12345@student.sk.ac.th\tm.1/1\n' +
        'kan@student.sk.ac.th\t M.1/1 \tตัวแทนห้อง\n' +
        'nok@student.sk.ac.th\tM.1/1\tหัวหน้าห้อง\n' +
        'somchai@sk.ac.th\tM.1/1\tครูประจำชั้น\n' +
        '"wilai@sk.ac.th","M.1/2","teacher"',
      CLASSES,
    );
    expect(rows.map((r) => [r.line, r.email, r.classId, r.role, r.owner, r.problem])).toEqual([
      [2, 's12345@student.sk.ac.th', 'c1', 'STUDENT', false, null],
      [3, 'kan@student.sk.ac.th', 'c1', 'STUDENT_MANAGER', false, null],
      [4, 'nok@student.sk.ac.th', 'c1', 'STUDENT_MANAGER', false, null],
      [5, 'somchai@sk.ac.th', 'c1', 'TEACHER', true, null],
      [6, 'wilai@sk.ac.th', 'c2', 'TEACHER', false, null],
    ]);
  });

  it('flags bad addresses, unknown roles, unknown, archived and ambiguous classes, and repeats', () => {
    const rows = parseClassList(
      [
        'e@x.th, M.1/1',
        'not-an-email, M.1/1',
        'a@x.th, M.1/1, principal',
        'b@x.th, M.9/9',
        'c@x.th, M.1/3',
        'd@x.th, twin',
        'E@x.th, m.1/1',
      ].join('\n'),
      CLASSES,
    );
    expect(rows.map((r) => r.problem)).toEqual([
      null,
      'email',
      'role',
      'class',
      'class',
      'ambiguous',
      'duplicate',
    ]);
    expect(missingClasses(rows)).toEqual(['M.9/9', 'M.1/3']);
  });

  it('keeps commas inside a class name (a spreadsheet paste, or quoted CSV)', () => {
    const classes = [{ id: 'g', name: 'Grade 10, Section B', archived: false }];
    const rows = parseClassList(
      'a@x.th\tGrade 10, Section B\tmanager\nb@x.th,"Grade 10, Section B",student',
      classes,
    );
    expect(rows.map((r) => [r.classId, r.role, r.problem])).toEqual([
      ['g', 'STUDENT_MANAGER', null],
      ['g', 'STUDENT', null],
    ]);
  });

  it('ignores blank lines', () => {
    expect(parseClassList('\n\n  \n', CLASSES)).toEqual([]);
  });
});
