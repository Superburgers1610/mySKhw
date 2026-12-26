import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { assignment, at, completion, data, override, task } from '@/domain/testFixtures';
import type {
  BellPeriod,
  CoTeacherRequest,
  PlanBlock,
  RealtimeEvent,
  TimetableSettings,
  TimetableSlot,
} from '@/domain/types';
import { applyEvent } from './applyEvent';
import { connectRealtime, emitUndo, useAppStore } from './index';
import { buildFeedItems } from '@/domain/feed';
import { SUBJECT_PALETTE } from '@/domain/subjects';
import { MAIN_CLASS_ID } from './demo';
import { DEMO_USER_ID } from './seed';
import {
  selectEntityData,
  selectOverviewStats,
  selectRoster,
  selectStudentSummaries,
  selectTeacherSlices,
} from './selectors';
import { useToasts } from './toasts';
import type { ClassRole } from '@/domain/permissions';

describe('applyEvent (one reducer)', () => {
  const base = {
    ...data({
      assignments: [assignment('a'), assignment('b')],
      completions: [completion('a', 'me', at(0, 8)), completion('a', 'amy'), completion('b', 'me')],
      overrides: [override('a', at(2))],
      tasks: [task('p')],
    }),
    timetable: {} as Record<string, TimetableSlot>,
    timetableSettings: {} as Record<string, TimetableSettings>,
    bellSchedule: [] as BellPeriod[],
    coTeacherRequests: {} as Record<string, CoTeacherRequest>,
    planBlocks: {} as Record<string, PlanBlock>,
  };
  const apply = (e: RealtimeEvent) => ({ ...base, ...applyEvent(base, e) });

  it('ASSIGNMENT_CREATED / UPDATED upsert', () => {
    const next = apply({
      type: 'ASSIGNMENT_UPDATED',
      classId: 'c1',
      assignment: assignment('a', { title: 'New' }),
    });
    expect(next.assignments.a?.title).toBe('New');
    expect(
      Object.keys(
        apply({ type: 'ASSIGNMENT_CREATED', classId: 'c1', assignment: assignment('c') })
          .assignments,
      ),
    ).toHaveLength(3);
  });

  it('ASSIGNMENT_DELETED removes the item but keeps its completions and overrides (undo)', () => {
    const next = apply({ type: 'ASSIGNMENT_DELETED', classId: 'c1', assignmentId: 'a' });
    expect(next.assignments.a).toBeUndefined();
    expect(next.completions).toBe(base.completions); // untouched
    expect(next.overrides).toBe(base.overrides);
  });

  it('STATS_UPDATED sets the class count; own completions move a known count once', () => {
    const withStats = { ...base, stats: {} as Record<string, number> };
    const s1 = {
      ...withStats,
      ...applyEvent(withStats, {
        type: 'STATS_UPDATED',
        classId: 'c1',
        assignmentId: 'b',
        count: 9,
      }),
    };
    expect(s1.stats?.b).toBe(9);
    const c = completion('b', 'amy');
    const s2 = {
      ...s1,
      ...applyEvent(s1, { type: 'TASK_COMPLETED', classId: 'c1', completion: c }),
    };
    expect(s2.stats?.b).toBe(10);
    const again = {
      ...s2,
      ...applyEvent(s2, { type: 'TASK_COMPLETED', classId: 'c1', completion: c }),
    };
    expect(again.stats?.b).toBe(10); // re-applied echo: no double count
    const s3 = {
      ...again,
      ...applyEvent(again, {
        type: 'TASK_UNCOMPLETED',
        classId: 'c1',
        assignmentId: 'b',
        userId: 'amy',
      }),
    };
    expect(s3.stats?.b).toBe(9);
  });

  it('a counted TASK_COMPLETED / TASK_UNCOMPLETED moves the row but not the count', () => {
    const withStats = { ...base, stats: { b: 9 } as Record<string, number> };
    const c = completion('b', 'amy');
    const done = {
      ...withStats,
      ...applyEvent(withStats, {
        type: 'TASK_COMPLETED',
        classId: 'c1',
        completion: c,
        counted: true,
      }),
    };
    expect(Object.values(done.completions).some((x) => x.id === c.id)).toBe(true);
    expect(done.stats.b).toBe(9);
    const undone = {
      ...done,
      ...applyEvent(done, {
        type: 'TASK_UNCOMPLETED',
        classId: 'c1',
        assignmentId: 'b',
        userId: 'amy',
        counted: true,
      }),
    };
    expect(Object.values(undone.completions).some((x) => x.id === c.id)).toBe(false);
    expect(undone.stats.b).toBe(9);
  });

  it('TASK_COMPLETED keeps one completion per item and user (idempotent)', () => {
    const again = completion('a', 'me', at(0, 9));
    const next = apply({
      type: 'TASK_COMPLETED',
      classId: 'c1',
      completion: { ...again, id: 'new' },
    });
    const mine = Object.values(next.completions).filter(
      (c) => c.assignmentId === 'a' && c.userId === 'me',
    );
    expect(mine).toEqual([{ ...again, id: 'new' }]);
  });

  it('TASK_UNCOMPLETED removes only that user’s completion', () => {
    const next = apply({
      type: 'TASK_UNCOMPLETED',
      classId: 'c1',
      assignmentId: 'a',
      userId: 'me',
    });
    expect(
      Object.values(next.completions)
        .map((c) => `${c.assignmentId}:${c.userId}`)
        .sort(),
    ).toEqual(['a:amy', 'b:me']);
  });

  it('personal task and override events', () => {
    expect(
      apply({ type: 'PERSONAL_TASK_UPSERTED', task: task('q') }).personalTasks.q,
    ).toBeDefined();
    expect(
      apply({ type: 'PERSONAL_TASK_DELETED', userId: 'me', taskId: 'p' }).personalTasks,
    ).toEqual({});
    const set = apply({ type: 'OVERRIDE_SET', override: { ...override('a', at(3)), id: 'o2' } });
    expect(Object.values(set.overrides)).toEqual([{ ...override('a', at(3)), id: 'o2' }]);
    expect(apply({ type: 'OVERRIDE_CLEARED', userId: 'me', assignmentId: 'a' }).overrides).toEqual(
      {},
    );
  });

  it('plan events set and remove the user’s blocks', () => {
    const block = {
      id: 'b1',
      userId: 'me',
      taskId: 'p',
      day: '2026-09-23',
      start: 960,
      minutes: 30,
    };
    const planned = apply({ type: 'PLAN_SET', block });
    expect(planned.planBlocks).toEqual({ b1: block });
    expect(
      applyEvent(planned, { type: 'PLAN_REMOVED', userId: 'me', blockId: 'b1' }).planBlocks,
    ).toEqual({});
  });

  it('class, membership, subject and timetable events replace their rows', () => {
    const member = {
      id: 'm9',
      classId: 'c2',
      userId: 'me',
      role: 'TEACHER' as const,
      joinedAt: at(0),
    };
    const room = {
      id: 'c2',
      name: 'New',
      code: 'H3RT9B',
      ownerId: 'me',
      archived: false,
      createdAt: at(0),
    };
    const created = apply({
      type: 'CLASS_CREATED',
      classId: 'c2',
      classRoom: room,
      subjects: [{ id: 's9', classId: 'c2', name: 'Thai', color: 'blue', sortOrder: 0 }],
      membership: member,
    });
    expect(created.classes.c2).toEqual(room);
    expect(created.subjects.s9).toBeDefined();
    expect(created.memberships.m9).toEqual(member);
    expect(created.timetableSettings['c2']).toMatchObject({ includeSaturday: false });
    const removed = apply({
      type: 'MEMBERSHIP_REMOVED',
      classId: 'c1',
      membershipId: 'm-c1-amy',
      userId: 'amy',
    });
    expect(Object.keys(removed.memberships)).toHaveLength(Object.keys(base.memberships).length - 1);
    const subjects = apply({ type: 'SUBJECTS_UPDATED', classId: 'c1', subjects: [] });
    expect(Object.values(subjects.subjects)).toEqual([]);
    const tt = apply({
      type: 'TIMETABLE_UPDATED',
      classId: 'c1',
      slots: [{ id: 't1', classId: 'c1', dayOfWeek: 1, periodNumber: 1, subjectId: 's1' }],
      bells: [{ classId: 'c1', periodNumber: 1, start: '08:00', end: '08:50' }],
      settings: { classId: 'c1', includeSaturday: true, includeSunday: false },
    });
    expect(Object.keys(tt.timetable)).toEqual(['t1']);
    expect(tt.bellSchedule).toHaveLength(1);
    expect(tt.timetableSettings['c1']?.includeSaturday).toBe(true);
    const req = { id: 'r1', classId: 'c1', userId: 'x', createdAt: at(0) };
    const asked = apply({ type: 'COTEACHER_REQUESTED', classId: 'c1', request: req });
    expect(asked.coTeacherRequests['r1']).toEqual(req);
    expect(
      applyEvent(asked, {
        type: 'COTEACHER_REQUEST_RESOLVED',
        classId: 'c1',
        requestId: 'r1',
        userId: 'x',
      }).coTeacherRequests,
    ).toEqual({});
  });
});

describe('store actions through the realtime mock', () => {
  let disconnect: () => void;
  beforeEach(() => {
    useAppStore.getState().resetDemo();
    useAppStore.setState({ session: { userId: DEMO_USER_ID, provider: 'google' } });
    disconnect = connectRealtime();
  });
  afterEach(() => disconnect());

  const mine = (id: string) =>
    Object.values(useAppStore.getState().completions).find(
      (c) => c.assignmentId === id && c.userId === DEMO_USER_ID,
    );

  it('checks off and un-checks, and logs the envelopes on the user channel only', () => {
    const undo = useAppStore.getState().toggleComplete('a-lab-report');
    expect(mine('a-lab-report')).toBeDefined();
    expect(undo).toMatchObject({ type: 'TASK_UNCOMPLETED', assignmentId: 'a-lab-report' });
    // Alex is a student: they hear their own completion on user:, never on the teacher channel.
    expect(useAppStore.getState().dev.log.map((e) => e.channel)).toEqual([`user:${DEMO_USER_ID}`]);

    emitUndo(undo!);
    expect(mine('a-lab-report')).toBeUndefined();
  });

  it('undoing an un-check restores the original timestamp', () => {
    const original = mine('a-problem-set-4')!;
    const undo = useAppStore.getState().toggleComplete('a-problem-set-4');
    expect(mine('a-problem-set-4')).toBeUndefined();
    emitUndo(undo!);
    expect(mine('a-problem-set-4')?.completedAt).toBe(original.completedAt);
  });

  it('teachers cannot check off, and events/announcements have no checkbox', () => {
    useAppStore.setState((s) => ({
      dev: { ...s.dev, roleOverride: { [MAIN_CLASS_ID]: 'CO_TEACHER' } },
    }));
    expect(useAppStore.getState().toggleComplete('a-lab-report')).toBeNull();
    useAppStore.setState((s) => ({ dev: { ...s.dev, roleOverride: {} } }));
    expect(useAppStore.getState().toggleComplete('a-field-trip')).toBeNull();
    expect(useAppStore.getState().toggleComplete('a-no-lab')).toBeNull();
  });

  it('personal tasks: create, toggle, edit, delete — each with a working undo', () => {
    const s = () => useAppStore.getState();
    const undoCreate = s().savePersonalTask({
      title: '  Buy pens ',
      dueDate: null,
      allDay: true,
      workload: 1,
      notes: ' ',
    });
    const created = Object.values(s().personalTasks).find((t) => t.title === '  Buy pens ');
    expect(created).toMatchObject({ userId: DEMO_USER_ID, isCompleted: false, notes: undefined });

    const undoToggle = s().togglePersonalTask(created!.id);
    expect(s().personalTasks[created!.id]?.isCompleted).toBe(true);
    emitUndo(undoToggle!);
    expect(s().personalTasks[created!.id]?.isCompleted).toBe(false);

    const undoEdit = s().savePersonalTask({
      id: created!.id,
      title: 'Buy pens',
      dueDate: at(1),
      allDay: true,
      workload: 2,
    });
    expect(s().personalTasks[created!.id]).toMatchObject({ title: 'Buy pens', workload: 2 });
    emitUndo(undoEdit!);
    expect(s().personalTasks[created!.id]?.title).toBe('  Buy pens ');

    const undoDelete = s().deletePersonalTask(created!.id);
    expect(s().personalTasks[created!.id]).toBeUndefined();
    emitUndo(undoDelete!);
    expect(s().personalTasks[created!.id]).toBeDefined();

    emitUndo(undoCreate!);
    expect(s().personalTasks[created!.id]).toBeUndefined();
  });

  it('class items: students cannot post; managers post, edit and delete, each with undo', () => {
    const s = () => useAppStore.getState();
    const input = {
      classId: MAIN_CLASS_ID,
      title: ' Unit 4 quiz ',
      type: 'QUIZ' as const,
      subjectId: null,
      dueDate: at(2, 8),
      allDay: false,
      workload: 3 as const,
    };
    expect(s().saveAssignment(input)).toBeNull(); // Alex is a plain Student

    s().setRoleOverride(MAIN_CLASS_ID, 'STUDENT_MANAGER');
    const undoCreate = s().saveAssignment(input);
    const created = Object.values(s().assignments).find((a) => a.title === 'Unit 4 quiz')!;
    expect(created).toMatchObject({ createdBy: DEMO_USER_ID, type: 'QUIZ' });

    const undoEdit = s().saveAssignment({ ...input, id: created.id, title: 'Unit 4 test' });
    expect(s().assignments[created.id]).toMatchObject({
      title: 'Unit 4 test',
      updatedBy: DEMO_USER_ID,
    });
    emitUndo(undoEdit!);
    expect(s().assignments[created.id]?.title).toBe('Unit 4 quiz');

    // Delete keeps completions, so undo brings the class progress back (soft delete).
    const done = Object.values(s().completions).filter((c) => c.assignmentId === 'a-lab-report');
    const undoDelete = s().deleteAssignment('a-lab-report');
    expect(s().assignments['a-lab-report']).toBeUndefined();
    emitUndo(undoDelete!);
    expect(s().assignments['a-lab-report']).toBeDefined();
    expect(Object.values(s().completions).filter((c) => c.assignmentId === 'a-lab-report')).toEqual(
      done,
    );

    emitUndo(undoCreate!);
    expect(s().assignments[created.id]).toBeUndefined();
    s().setRoleOverride(MAIN_CLASS_ID, null);
    expect(s().dev.roleOverride).toEqual({});
  });

  it('personal due date: set, change, remove with undo; never for teachers', () => {
    const s = () => useAppStore.getState();
    const mineOverride = () =>
      Object.values(s().overrides).find(
        (o) => o.assignmentId === 'a-lab-report' && o.userId === DEMO_USER_ID,
      );
    const undoSet = s().setOverride('a-lab-report', { due: at(0, 13), allDay: false });
    expect(mineOverride()).toMatchObject({ overrideDueDate: at(0, 13), allDay: false });
    expect(mineOverride()?.seenClassDueDate).toBe(s().assignments['a-lab-report']?.dueDate);
    // Private: only on the user's own channel.
    expect(s().dev.log[0]?.channel).toBe(`user:${DEMO_USER_ID}`);

    const undoClear = s().setOverride('a-lab-report', null);
    expect(mineOverride()).toBeUndefined();
    emitUndo(undoClear!);
    expect(mineOverride()?.overrideDueDate).toBe(at(0, 13));
    emitUndo(undoSet!);
    expect(mineOverride()).toBeUndefined();

    s().setRoleOverride(MAIN_CLASS_ID, 'OWNER');
    expect(s().setOverride('a-lab-report', { due: at(1), allDay: true })).toBeNull();
    s().setRoleOverride(MAIN_CLASS_ID, null);
  });

  it('adds a subject once, with the next free color, only for managers', () => {
    const s = () => useAppStore.getState();
    expect(s().addSubject(MAIN_CLASS_ID, 'Geography 2')).toBeNull(); // plain Student
    s().setRoleOverride(MAIN_CLASS_ID, 'STUDENT_MANAGER');
    const inClass = () => Object.values(s().subjects).filter((x) => x.classId === MAIN_CLASS_ID);
    const before = inClass();
    const added = s().addSubject(MAIN_CLASS_ID, '  Health ')!;
    expect(added).toMatchObject({ name: 'Health', classId: MAIN_CLASS_ID });
    const used = new Set(before.map((x) => x.color));
    expect(added.color).toBe(SUBJECT_PALETTE.find((c) => !used.has(c)) ?? 'neutral');
    expect(s().subjects[added.id]).toEqual(added);
    expect(s().addSubject(MAIN_CLASS_ID, 'health')).toEqual(added); // same name: no duplicate
    expect(inClass()).toHaveLength(before.length + 1);
    s().setRoleOverride(MAIN_CLASS_ID, null);
  });

  it('a rejected change rolls back and offers Try again', async () => {
    const s = () => useAppStore.getState();
    s().updateDev({ failNext: true });
    s().toggleComplete('a-lab-report');
    expect(mine('a-lab-report')).toBeDefined(); // optimistic
    await Promise.resolve();
    await Promise.resolve();
    expect(mine('a-lab-report')).toBeUndefined(); // rolled back
    const [toast] = useToasts.getState().toasts;
    expect(toast?.error).toBe(true);
    toast!.retry!();
    expect(mine('a-lab-report')).toBeDefined();
  });

  it('peer check-offs reach a student as a count only', () => {
    const s = () => useAppStore.getState();
    const count = () =>
      buildFeedItems(selectEntityData(s()), DEMO_USER_ID).find(
        (i) => i.kind === 'class' && i.assignment.id === a.id,
      ) as { completionCount: number } | undefined;
    const rowsBefore = Object.keys(s().completions).length;
    const a = s().simulate('peerCheck')!;
    expect(a).toBeTruthy();
    // The classmate's completion went to the teacher and classmate channels, not this student's.
    expect(Object.keys(s().completions)).toHaveLength(rowsBefore);
    expect(s().dev.log.map((e) => e.channel)).toEqual([`class:${a.classId}`]);
    expect(s().stats?.[a.id]).toBe(count()!.completionCount);
    // The student's own check-off moves the known count too.
    const before = count()!.completionCount;
    if (!mine(a.id)) {
      s().toggleComplete(a.id);
      expect(count()!.completionCount).toBe(before + 1);
    }
  });

  it('dismisses notices per user', () => {
    useAppStore.getState().dismissNotice('a-no-lab');
    expect(useAppStore.getState().dismissedNotices[DEMO_USER_ID]).toEqual(['a-no-lab']);
  });
});

describe('sign-in, join and create class', () => {
  let disconnect: () => void = () => {};
  const s = () => useAppStore.getState();
  const signInAs = (email: string, name = 'Someone') => {
    disconnect();
    const result = s().signIn({ email, name });
    disconnect = connectRealtime();
    return result;
  };
  beforeEach(() => {
    s().signOut();
    s().resetDemo();
  });
  afterEach(() => disconnect());

  it('starts signed out and accepts only school accounts', () => {
    expect(s().session.userId).toBeNull();
    expect(signInAs('peterp.2009@gmail.com')).toBe('wrongAccount');
    expect(s().session.userId).toBeNull();
    expect(signInAs('peter.par@student.sk.ac.th')).toBe('ok');
    expect(s().session.userId).toBe(DEMO_USER_ID);
    expect(s().ui.activeClassId).toBe(MAIN_CLASS_ID);
  });

  it('creates an account for a new school address, with no class yet', () => {
    signInAs('harry.pot@student.sk.ac.th', 'Harry Potter');
    const me = s().users[s().session.userId!];
    expect(me).toMatchObject({ email: 'harry.pot@student.sk.ac.th', fullName: 'Harry Potter' });
    expect(Object.values(s().memberships).some((m) => m.userId === me!.id)).toBe(false);
  });

  it('previews a class by code (any case, with a dash) with counts only', () => {
    const preview = s().previewClass('k7q-4mx');
    expect(preview).toMatchObject({ teacher: 'Ms. Honey', students: 28, subjects: 9 });
    expect(JSON.stringify(preview)).not.toContain('Hermione Granger'); // no students' names
    expect(s().previewClass('K7Q4MZ')).toBeNull();
  });

  it('a student joins at once; joining again says already a member', () => {
    signInAs('harry.pot@student.sk.ac.th', 'Harry Potter');
    const result = s().joinClass('B6ZW2P');
    expect(result.kind).toBe('joined');
    const me = s().session.userId!;
    expect(
      Object.values(s().memberships).find((m) => m.userId === me && m.classId === 'c-science-club')
        ?.role,
    ).toBe('STUDENT');
    expect(s().joinClass('B6ZW2P').kind).toBe('already');
    expect(s().joinClass('ZZZZZZ').kind).toBe('notFound');
  });

  it('a staff member entering a code sends a co-teacher request instead', () => {
    signInAs('eikichi.o@sk.ac.th', 'Mr. Onizuka');
    expect(s().joinClass('K7Q4MX').kind).toBe('requested');
    const me = s().session.userId!;
    expect(Object.values(s().coTeacherRequests).filter((r) => r.userId === me)).toHaveLength(1);
    expect(Object.values(s().memberships).some((m) => m.userId === me)).toBe(false);
    s().joinClass('K7Q4MX'); // asking twice doesn't duplicate the request
    expect(Object.values(s().coTeacherRequests).filter((r) => r.userId === me)).toHaveLength(1);
  });

  it('only staff create classes; the creator owns it with a fresh valid code', () => {
    signInAs('harry.pot@student.sk.ac.th');
    expect(s().createClass({ name: 'Grade 9 A', subjects: [] })).toBeNull();
    signInAs('eikichi.o@sk.ac.th');
    const room = s().createClass({
      name: ' Grade 11, Section C ',
      subjects: ['Math', 'PE', 'Thai'],
    });
    expect(room).toMatchObject({ name: 'Grade 11, Section C', ownerId: s().session.userId });
    expect(room!.code).toMatch(/^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$/);
    expect(Object.values(s().classes).filter((c) => c.code === room!.code)).toHaveLength(1);
    const subjects = Object.values(s().subjects).filter((x) => x.classId === room!.id);
    expect(subjects.map((x) => [x.name, x.color])).toEqual([
      ['Math', 'blue'],
      ['PE', 'neutral'],
      ['Thai', 'teal'],
    ]);
    expect(s().ui.activeClassId).toBe(room!.id);
  });
});

describe('timetable editing', () => {
  const s = () => useAppStore.getState();
  let disconnect: () => void = () => {};
  beforeEach(() => {
    s().resetDemo();
    s().setSignedIn(true);
    disconnect = connectRealtime();
  });
  afterEach(() => disconnect());
  const slotAt = (dow: number, n: number) =>
    Object.values(s().timetable).find(
      (x) => x.classId === MAIN_CLASS_ID && x.dayOfWeek === dow && x.periodNumber === n,
    );

  it('students cannot edit; managers set a slot and undo restores it', () => {
    // Tuesday period 5 is free in the seed.
    expect(s().saveSlot(MAIN_CLASS_ID, 2, 5, { subjectId: 's-art' })).toBeNull();
    s().setRoleOverride(MAIN_CLASS_ID, 'STUDENT_MANAGER');
    const before = slotAt(2, 5);
    const undo = s().saveSlot(MAIN_CLASS_ID, 2, 5, {
      subjectId: 's-art',
      roomNumber: ' Art room ',
    });
    expect(slotAt(2, 5)).toMatchObject({ subjectId: 's-art', roomNumber: 'Art room' });
    emitUndo(undo!);
    expect(slotAt(2, 5)).toEqual(before);
  });

  it('bells and weekends: removed periods take their slots along', () => {
    s().setRoleOverride(MAIN_CLASS_ID, 'CO_TEACHER');
    const bells = s().bellSchedule.filter((b) => b.classId === MAIN_CLASS_ID && b.periodNumber < 9);
    s().saveBells(MAIN_CLASS_ID, bells, { includeSaturday: true, includeSunday: false });
    // The seed's periods are 1–9 (lunch is one of them): dropping 9 leaves eight.
    expect(s().bellSchedule.filter((b) => b.classId === MAIN_CLASS_ID)).toHaveLength(8);
    expect(
      Object.values(s().timetable).some((x) => x.classId === MAIN_CLASS_ID && x.periodNumber === 9),
    ).toBe(false);
    expect(s().timetableSettings[MAIN_CLASS_ID]?.includeSaturday).toBe(true);
  });

  it('short days: managers set them, other timetable saves keep them, undo restores', () => {
    const days = () => s().timetableSettings[MAIN_CLASS_ID]?.shortDays;
    s().setRoleOverride(MAIN_CLASS_ID, 'STUDENT');
    expect(s().saveShortDays(MAIN_CLASS_ID, ['2026-09-25'])).toBeNull();
    s().setRoleOverride(MAIN_CLASS_ID, 'STUDENT_MANAGER');
    const undo = s().saveShortDays(MAIN_CLASS_ID, ['2026-09-25']);
    s().saveSlot(MAIN_CLASS_ID, 2, 5, { subjectId: 's-art' });
    const bells = s().bellSchedule.filter((b) => b.classId === MAIN_CLASS_ID);
    s().saveBells(MAIN_CLASS_ID, bells, { includeSaturday: true, includeSunday: false });
    expect(days()).toEqual(['2026-09-25']);
    emitUndo(undo!);
    // An explicit empty list, so the server clears them too.
    expect(days()).toEqual([]);
  });

  it('lunch: one cell a day, moved by marking another, cleared by giving it a subject', () => {
    s().setRoleOverride(MAIN_CLASS_ID, 'CO_TEACHER');
    const lunch = () => s().timetableSettings[MAIN_CLASS_ID]?.lunch?.[3];
    expect(lunch()).toBe(5); // Wednesday's lunch in the seed
    s().saveSlot(MAIN_CLASS_ID, 3, 4, 'lunch');
    expect(lunch()).toBe(4);
    expect(slotAt(3, 4)).toBeUndefined();
    s().saveSlot(MAIN_CLASS_ID, 3, 4, { subjectId: 's-art' });
    expect(lunch()).toBeUndefined();
  });
});

// Every row of the permission table, enforced by the store actions themselves (not only by hidden
// buttons). Alex acts in the main class through the Role Simulator.
describe('permission table rows enforced by store actions', () => {
  const s = () => useAppStore.getState();
  let disconnect: () => void = () => {};
  const as = (role: ClassRole) => {
    disconnect();
    s().resetDemo();
    s().setSignedIn(true);
    s().setRoleOverride(MAIN_CLASS_ID, role);
    disconnect = connectRealtime();
  };
  afterEach(() => disconnect());
  const mia = 'm-c-g10b-u-mia';
  const kanya = 'm-c-g10b-u-kan';
  const chen = 'm-c-g10b-u-chen';
  const itemInput = {
    classId: MAIN_CLASS_ID,
    title: 'Quiz',
    type: 'QUIZ' as const,
    subjectId: 's-math',
    dueDate: null,
    allDay: true,
    workload: 2 as const,
  };
  const rows: [string, (r: ClassRole) => boolean, ClassRole[]][] = [
    ['check off items', () => !!s().toggleComplete('a-lab-report'), ['STUDENT', 'STUDENT_MANAGER']],
    [
      'personal due dates',
      () => !!s().setOverride('a-lab-report', { due: at(3), allDay: true }),
      ['STUDENT', 'STUDENT_MANAGER'],
    ],
    [
      'post class items',
      () => !!s().saveAssignment(itemInput),
      ['STUDENT_MANAGER', 'CO_TEACHER', 'OWNER'],
    ],
    [
      'delete class items',
      () => !!s().deleteAssignment('a-lab-report'),
      ['STUDENT_MANAGER', 'CO_TEACHER', 'OWNER'],
    ],
    [
      'edit subjects',
      () => {
        const list = Object.values(s().subjects).filter((x) => x.classId === MAIN_CLASS_ID);
        return !!s().saveSubjects(MAIN_CLASS_ID, [...list].reverse());
      },
      ['STUDENT_MANAGER', 'CO_TEACHER', 'OWNER'],
    ],
    [
      'edit timetable and bells',
      () => !!s().saveSlot(MAIN_CLASS_ID, 3, 4, { subjectId: 's-art' }),
      ['STUDENT_MANAGER', 'CO_TEACHER', 'OWNER'],
    ],
    ['make student managers', () => !!s().setManager(kanya, true), ['CO_TEACHER', 'OWNER']],
    ['remove managers', () => !!s().setManager(mia, false), ['CO_TEACHER', 'OWNER']],
    ['remove students', () => !!s().removeMember(kanya), ['CO_TEACHER', 'OWNER']],
    [
      'add co-teachers',
      () => s().addCoTeacher(MAIN_CLASS_ID, 'eikichi.o@sk.ac.th') === 'added',
      ['OWNER'],
    ],
    ['remove co-teachers', () => !!s().removeMember(chen), ['OWNER']],
    ['approve co-teacher requests', () => s().resolveCoTeacherRequest('r-okafor', true), ['OWNER']],
    ['make a new class code', () => !!s().regenerateCode(MAIN_CLASS_ID), ['OWNER']],
    ['archive the class', () => !!s().archiveClass(MAIN_CLASS_ID), ['OWNER']],
    [
      'leave the class',
      () => s().leaveClass(MAIN_CLASS_ID),
      ['STUDENT', 'STUDENT_MANAGER', 'CO_TEACHER'],
    ],
  ];
  const ROLES: ClassRole[] = ['STUDENT', 'STUDENT_MANAGER', 'CO_TEACHER', 'OWNER'];
  for (const [name, act, allowed] of rows)
    it(`${name}: ${allowed.join(', ')}`, () => {
      for (const role of ROLES) {
        as(role);
        expect([role, act(role)]).toEqual([role, allowed.includes(role)]);
      }
    });

  it('the owner can never be removed, and add co-teacher accepts staff only', () => {
    as('OWNER');
    expect(s().removeMember('m-c-g10b-u-alvarez')).toBeNull();
    expect(s().addCoTeacher(MAIN_CLASS_ID, 'hermione.gra@student.sk.ac.th')).toBe('notStaff');
    expect(s().addCoTeacher(MAIN_CLASS_ID, 'tony.s@sk.ac.th')).toBe('already');
  });

  it('removing a subject with items needs a subject to move them to', () => {
    as('STUDENT_MANAGER');
    const rest = Object.values(s().subjects).filter(
      (x) => x.classId === MAIN_CLASS_ID && x.id !== 's-chem',
    );
    expect(s().saveSubjects(MAIN_CLASS_ID, rest)).toBeNull();
    expect(s().saveSubjects(MAIN_CLASS_ID, rest, 's-bio')).not.toBeNull();
    expect(s().assignments['a-lab-report']?.subjectId).toBe('s-bio');
    expect(s().subjects['s-chem']).toBeUndefined();
  });
});

describe('Me and settings', () => {
  let disconnect: () => void = () => {};
  const s = () => useAppStore.getState();
  beforeEach(() => {
    disconnect();
    s().signOut();
    s().resetDemo();
    s().signIn({ email: 'peter.par@student.sk.ac.th', name: 'Alex' });
    disconnect = connectRealtime();
  });
  afterEach(() => disconnect());

  it('saves a profile, refusing a taken or malformed username', () => {
    const other = Object.values(s().users).find((u) => u.id !== DEMO_USER_ID)!;
    expect(
      s().saveProfile({ fullName: 'Alex K', username: other.username, avatarColor: 'teal' }),
    ).toBe('taken');
    expect(
      s().saveProfile({ fullName: 'Alex K', username: 'No Spaces', avatarColor: 'teal' }),
    ).toBe('invalid');
    expect(s().saveProfile({ fullName: 'A', username: 'alex_k', avatarColor: 'teal' })).toBe(
      'invalid',
    );
    expect(
      s().saveProfile({ fullName: ' Alex K ', username: 'Alex_K2', avatarColor: 'teal' }),
    ).toBe('saved');
    expect(s().users[DEMO_USER_ID]).toMatchObject({
      fullName: 'Alex K',
      username: 'alex_k2',
      avatarColor: 'teal',
    });
  });

  it('exports only my own rows and never the calendar token', () => {
    const data = JSON.parse(s().exportMyData());
    expect(data.user.id).toBe(DEMO_USER_ID);
    for (const c of data.completions) expect(c.userId).toBe(DEMO_USER_ID);
    expect(data.settings.calendarToken).toBeUndefined();
    expect(JSON.stringify(data)).not.toContain('Hermione Granger'); // no classmates (completion privacy)
  });

  it('deletes a student account: leaves classes, drops tasks, signs out', () => {
    expect(s().deleteAccount()).toBe(true);
    expect(s().session.userId).toBeNull();
    expect(Object.values(s().memberships).some((m) => m.userId === DEMO_USER_ID)).toBe(false);
    expect(Object.values(s().personalTasks).some((t) => t.userId === DEMO_USER_ID)).toBe(false);
  });

  it('refuses to delete an account that still owns a class', () => {
    disconnect();
    s().signIn({ email: 'jennifer.h@sk.ac.th', name: 'Ms. Honey' });
    disconnect = connectRealtime();
    expect(s().deleteAccount()).toBe(false);
    expect(s().session.userId).not.toBeNull();
  });

  it('connects, flags and disconnects Google Calendar (mock)', async () => {
    await s().connectGoogle();
    expect(s().settings.googleCalendar).toMatchObject({
      status: 'active',
      email: 'peter.par@student.sk.ac.th',
    });
    s().simulateGoogle('revoked');
    expect(s().settings.googleCalendar.status).toBe('needs_reauth');
    s().setGoogleOptions({ includePersonal: false });
    await s().disconnectGoogle(true);
    expect(s().settings.googleCalendar.status).toBe('disconnected');
    expect(s().settings.googleCalendar.options.includePersonal).toBe(false);
  });

  it('resets the subscribe link to a new token', () => {
    const before = s().settings.calendarToken;
    s().resetCalendarToken();
    expect(s().settings.calendarToken).not.toBe(before);
  });
});

describe('teacher-only selectors are gated', () => {
  const s = () => useAppStore.getState();
  const now = new Date('2026-09-23T10:00:00+07:00');
  beforeEach(() => {
    s().signOut();
    s().resetDemo();
    s().signIn({ email: 'peter.par@student.sk.ac.th', name: 'Alex' });
  });
  const as = (role: ClassRole | undefined) => {
    s().setRoleOverride(MAIN_CLASS_ID, role ?? null);
    return selectTeacherSlices(s());
  };

  it.each(['STUDENT', 'STUDENT_MANAGER'] as ClassRole[])(
    '%s gets no roster, summaries or stats',
    (role) => {
      const slices = as(role);
      expect(selectRoster(slices, 'a-lab-report', 'en')).toBeNull();
      expect(selectStudentSummaries(slices, MAIN_CLASS_ID, now, 'en')).toBeNull();
      expect(selectOverviewStats(slices, MAIN_CLASS_ID, now)).toBeNull();
    },
  );

  it.each(['CO_TEACHER', 'OWNER'] as ClassRole[])(
    '%s sees the roster, never teachers in it',
    (role) => {
      const slices = as(role);
      const roster = selectRoster(slices, 'a-lab-report', 'en')!;
      expect(roster.done.length + roster.notYet.length).toBe(28);
      const teacherIds = Object.values(s().memberships)
        .filter((m) => m.classId === MAIN_CLASS_ID && m.role === 'TEACHER')
        .map((m) => m.userId);
      for (const r of [...roster.done, ...roster.notYet])
        expect(teacherIds).not.toContain(r.userId);
      const rows = selectStudentSummaries(slices, MAIN_CLASS_ID, now, 'en')!;
      expect(rows).toHaveLength(28);
      for (let i = 1; i < rows.length; i++)
        expect(rows[i - 1]!.overdueCount).toBeGreaterThanOrEqual(rows[i]!.overdueCount);
    },
  );
});

describe('no limit on Student Managers', () => {
  it('a teacher can make every student a manager', () => {
    const s = () => useAppStore.getState();
    s().signOut();
    s().resetDemo();
    s().signIn({ email: 'jennifer.h@sk.ac.th', name: 'Ms. Honey' });
    const disconnect = connectRealtime();
    const students = Object.values(s().memberships).filter(
      (m) => m.classId === MAIN_CLASS_ID && m.role === 'STUDENT',
    );
    for (const m of students) expect(s().setManager(m.id, true)).toBeTruthy();
    expect(
      Object.values(s().memberships).filter(
        (m) => m.classId === MAIN_CLASS_ID && m.role === 'STUDENT',
      ),
    ).toHaveLength(0);
    disconnect();
  });
});
