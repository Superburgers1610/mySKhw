import { describe, expect, it } from 'vitest';
import {
  can,
  type Capability,
  type ClassRole,
  classRole,
  effectiveRole,
  isEligibleRole,
} from './permissions';

const ROLES: ClassRole[] = ['STUDENT', 'STUDENT_MANAGER', 'CO_TEACHER', 'OWNER'];

// Permissions with co-teachers, row by row: which roles may do it.
const TABLE: [string, Capability[], ClassRole[]][] = [
  [
    'check off items, personal due dates',
    ['item.complete', 'item.override'],
    ['STUDENT', 'STUDENT_MANAGER'],
  ],
  [
    'post / edit / delete class items',
    ['item.create', 'item.edit', 'item.delete'],
    ['STUDENT_MANAGER', 'CO_TEACHER', 'OWNER'],
  ],
  [
    'edit subjects, timetable, bell times',
    ['subjects.manage', 'timetable.edit'],
    ['STUDENT_MANAGER', 'CO_TEACHER', 'OWNER'],
  ],
  [
    'see roster and Students tab',
    ['completions.viewRoster', 'overview.view'],
    ['CO_TEACHER', 'OWNER'],
  ],
  ['make/remove student managers, remove students', ['members.promote'], ['CO_TEACHER', 'OWNER']],
  ['add/remove co-teachers, approve requests', ['coTeachers.manage'], ['OWNER']],
  ['new class code, archive class', ['class.regenerateCode', 'class.archive'], ['OWNER']],
  ['leave class', ['class.leave'], ['STUDENT', 'STUDENT_MANAGER', 'CO_TEACHER']],
];

describe('permissions matrix', () => {
  it.each(TABLE)('%s', (_, caps, allowed) => {
    for (const role of ROLES)
      for (const cap of caps) expect(can(role, cap), `${role} ${cap}`).toBe(allowed.includes(role));
  });

  it('students and managers never see rosters; teachers never check off', () => {
    expect(can('STUDENT_MANAGER', 'completions.viewRoster')).toBe(false);
    expect(can('OWNER', 'item.complete')).toBe(false);
    expect(can('CO_TEACHER', 'item.override')).toBe(false);
  });

  it('non-members can do nothing', () => {
    TABLE.flatMap(([, caps]) => caps).forEach((c) => expect(can(null, c)).toBe(false));
  });

  it('a teacher is the owner or a co-teacher', () => {
    expect(classRole('TEACHER', true)).toBe('OWNER');
    expect(classRole('TEACHER', false)).toBe('CO_TEACHER');
    expect(classRole('STUDENT_MANAGER', true)).toBe('STUDENT_MANAGER');
  });

  it('the simulator override wins, but only for members', () => {
    expect(effectiveRole('STUDENT', false, 'OWNER')).toBe('OWNER');
    expect(effectiveRole('TEACHER', true, undefined)).toBe('OWNER');
    expect(effectiveRole('STUDENT_MANAGER', false, undefined)).toBe('STUDENT_MANAGER');
    expect(effectiveRole(null, false, 'CO_TEACHER')).toBeNull();
  });

  it('eligible for the completion denominator: students and managers', () => {
    expect(isEligibleRole('STUDENT')).toBe(true);
    expect(isEligibleRole('STUDENT_MANAGER')).toBe(true);
    expect(isEligibleRole('TEACHER')).toBe(false);
  });
});
