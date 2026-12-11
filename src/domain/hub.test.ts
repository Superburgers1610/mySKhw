// Filters, notices, due labels, channel routing, lingering rows, type counts.
import { describe, expect, it } from 'vitest';
import { buildFeedItems, dueLabel, groupFeed, idOf } from './feed';
import {
  filterFeed,
  hasActiveFilters,
  normalizeSearch,
  parseFilters,
  sheetFilterCount,
  writeFilters,
} from './filter';
import { activeNotices } from './notices';
import { channelsFor, channelsForMember } from './realtime';
import { NOW, assignment, at, completion, data, task } from './testFixtures';
import { typeCounts } from './workload';

const d = data({
  assignments: [
    assignment('lab', { title: 'Lab report: titration', subjectId: 's1', type: 'HOMEWORK' }),
    assignment('test', { title: 'Unit test', subjectId: 's1', type: 'TEST', dueDate: at(2, 8) }),
    assignment('trip', {
      title: 'Field trip',
      subjectId: null,
      type: 'EVENT',
      workload: null,
      dueDate: at(1, 9),
    }),
    assignment('cafe', { title: 'Café visit', description: 'Résumé practice', subjectId: 's2' }),
    assignment('thai', { title: 'ส่งรายงาน Physics Lab', subjectId: 's2' }),
  ],
  tasks: [task('paper', { title: 'Buy graph paper', notes: 'squared' })],
});
const items = buildFeedItems(d, 'me');
const run = (query: string) =>
  filterFeed(items, parseFilters(new URLSearchParams(query)))
    .map(idOf)
    .sort();

describe('filters', () => {
  it('parses and writes the URL form, keeping unrelated params', () => {
    const f = parseFilters(
      new URLSearchParams('q=lab&subject=s1,personal&type=TEST,BOGUS&class=c1&completed=1'),
    );
    expect(f).toEqual({
      q: 'lab',
      subjects: ['s1', 'personal'],
      types: ['TEST'],
      classId: 'c1',
      completed: true,
    });
    const out = writeFilters(new URLSearchParams('item=a1&q=old'), { ...f, q: '', types: [] });
    expect(out.toString()).toBe('item=a1&subject=s1%2Cpersonal&class=c1&completed=1');
  });

  it('ORs within a category and ANDs across categories', () => {
    expect(run('subject=s1,personal')).toEqual(['lab', 'paper', 'test']);
    expect(run('subject=s1,personal&type=TEST')).toEqual(['test']);
    expect(run('subject=classwide')).toEqual(['trip']);
    expect(run('type=PERSONAL,EVENT')).toEqual(['paper', 'trip']);
  });

  it('scopes to a class (personal tasks have no class)', () => {
    expect(run('class=c1')).toEqual(['cafe', 'lab', 'test', 'thai', 'trip']);
    expect(run('class=c9')).toEqual([]);
  });

  it('searches title, description, subject and notes; case- and accent-insensitive', () => {
    expect(run('q=LAB')).toEqual(['lab', 'thai']);
    expect(run('q=resume')).toEqual(['cafe']);
    expect(run('q=math')).toEqual(['lab', 'test']); // subject name
    expect(run('q=squared')).toEqual(['paper']);
  });

  it('keeps Thai marks when normalizing (only Latin accents are stripped)', () => {
    expect(normalizeSearch('Café')).toBe('cafe');
    expect(normalizeSearch('ส่งรายงาน')).toBe('ส่งรายงาน');
    expect(run('q=ส่งรายงาน')).toEqual(['thai']);
    expect(run('q=สงรายงาน')).toEqual([]); // a missing tone mark is a different word
  });

  it('counts active filters', () => {
    const f = parseFilters(new URLSearchParams('type=TEST,QUIZ&class=c1'));
    expect(sheetFilterCount(f)).toBe(3);
    expect(hasActiveFilters(parseFilters(new URLSearchParams('completed=1')))).toBe(false);
    expect(hasActiveFilters(parseFilters(new URLSearchParams('q=%20x')))).toBe(true);
  });
});

describe('activeNotices', () => {
  const classes = new Set(['c1']);
  const notice = (id: string, p: Parameters<typeof assignment>[1]) =>
    assignment(id, { type: 'ANNOUNCEMENT', workload: null, ...p });

  it('keeps dated notices through their day, undated ones 14 days; newest first', () => {
    const list = activeNotices(
      [
        notice('today', { dueDate: at(0), createdAt: at(-1) }),
        notice('yesterday', { dueDate: at(-1), createdAt: at(-3) }),
        notice('fresh', { dueDate: null, createdAt: at(-2) }),
        notice('stale', { dueDate: null, createdAt: at(-15) }),
        notice('other-class', { classId: 'c2', dueDate: null, createdAt: at(-1) }),
        assignment('hw'),
      ],
      classes,
      NOW,
    );
    expect(list.map((n) => n.id)).toEqual(['today', 'fresh']);
  });

  it('keeps a pinned undated notice past 14 days', () => {
    const pinned = notice('pinned', { dueDate: null, createdAt: at(-30), pinned: true });
    expect(activeNotices([pinned], classes, NOW)).toEqual([pinned]);
  });
});

describe('dueLabel', () => {
  it.each([
    [null, false, 'none'],
    [at(0), true, 'today'],
    [at(0, 15, 30), false, 'time'],
    [at(1), true, 'tomorrow'],
    [at(-3, 23, 59), false, 'date'], // past days show the date: a bare "Sun" reads as the coming one
    [at(6), true, 'weekday'],
    [at(7), true, 'date'],
  ] as const)('%s (allDay %s) → %s', (due, allDay, kind) => {
    expect(dueLabel(due, allDay, NOW).kind).toBe(kind);
  });
});

describe('channel routing', () => {
  it('completions go to the teacher channel and the completer only — never the class channel', () => {
    const ch = channelsFor({
      type: 'TASK_COMPLETED',
      classId: 'c1',
      completion: completion('a', 'amy'),
    });
    expect(ch).toEqual(['class:c1:teacher', 'user:amy']);
    expect(ch).not.toContain('class:c1');
  });

  it('personal data stays on the owner’s channel; class changes go to the class', () => {
    expect(channelsFor({ type: 'PERSONAL_TASK_UPSERTED', task: task('p') })).toEqual(['user:me']);
    expect(channelsFor({ type: 'ASSIGNMENT_DELETED', classId: 'c1', assignmentId: 'a' })).toEqual([
      'class:c1',
    ]);
  });

  it('students never subscribe to the teacher channel', () => {
    expect(channelsForMember('me', [{ classId: 'c1', teaches: false }])).toEqual([
      'user:me',
      'class:c1',
    ]);
    expect(channelsForMember('t', [{ classId: 'c1', teaches: true }])).toContain(
      'class:c1:teacher',
    );
  });
});

describe('lingering check-off', () => {
  it('keeps a just-completed row in its original group until it leaves', () => {
    const d2 = data({
      assignments: [
        assignment('late', { dueDate: at(-1, 23, 59) }),
        assignment('now', { dueDate: at(0, 20) }),
      ],
      completions: [completion('late', 'me'), completion('now', 'me')],
    });
    const rows = buildFeedItems(d2, 'me');
    const { groups, completedCount } = groupFeed(rows, NOW, false, new Set(['late', 'now']));
    expect(groups.map((g) => [g.key, g.items.map(idOf)])).toEqual([
      ['overdue', ['late']],
      ['today', ['now']],
    ]);
    expect(completedCount).toBe(0);
  });

  it('keeps its position within the group (it does not jump to the end)', () => {
    const d2 = data({
      assignments: [
        assignment('first', { dueDate: at(0, 13) }),
        assignment('second', { dueDate: at(0, 15) }),
        assignment('third', { dueDate: at(0, 17) }),
      ],
      completions: [completion('first', 'me')],
    });
    const { groups } = groupFeed(buildFeedItems(d2, 'me'), NOW, false, new Set(['first']));
    expect(groups[0]?.items.map(idOf)).toEqual(['first', 'second', 'third']);
  });
});

describe('typeCounts', () => {
  it('counts the given items by type, personal tasks as PERSONAL', () => {
    expect(typeCounts(items, ['lab', 'test', 'paper', 'cafe'])).toEqual({
      HOMEWORK: 2,
      TEST: 1,
      PERSONAL: 1,
    });
  });
});
