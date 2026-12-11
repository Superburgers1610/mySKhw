// Test-only builders for domain tests. Not imported by app code.
import type {
  Assignment,
  Completion,
  EntityData,
  Membership,
  PersonalOverride,
  PersonalTask,
  Role,
  User,
} from './types';

/** Wednesday 23 Sep 2026, 10:00 in Bangkok (tests pin TZ=Asia/Bangkok). */
export const NOW = new Date('2026-09-23T10:00:00+07:00');

/** Local time on a day offset from NOW's day, as ISO. */
export const at = (dayOffset: number, h = 0, m = 0): string => {
  const d = new Date(NOW);
  d.setDate(d.getDate() + dayOffset);
  d.setHours(h, m, 0, 0);
  return d.toISOString();
};

export const assignment = (id: string, p: Partial<Assignment> = {}): Assignment => ({
  id,
  classId: 'c1',
  title: id,
  type: 'HOMEWORK',
  subjectId: 's1',
  dueDate: at(0, 23, 59),
  allDay: false,
  workload: 2,
  createdBy: 'mgr',
  createdAt: at(-10),
  ...p,
});

export const member = (userId: string, role: Role = 'STUDENT', classId = 'c1'): Membership => ({
  id: `m-${classId}-${userId}`,
  classId,
  userId,
  role,
  joinedAt: at(-30),
});

export const user = (id: string, fullName = id): User => ({
  id,
  email: `${id}@x.test`,
  fullName,
  username: id,
  avatarColor: 'blue',
  createdAt: at(-30),
});

export const completion = (
  assignmentId: string,
  userId: string,
  completedAt = at(0, 9),
): Completion => ({
  id: `k-${assignmentId}-${userId}`,
  assignmentId,
  userId,
  completedAt,
});

export const task = (id: string, p: Partial<PersonalTask> = {}): PersonalTask => ({
  id,
  userId: 'me',
  title: id,
  dueDate: at(0),
  allDay: true,
  workload: 1,
  isCompleted: false,
  createdAt: at(-5),
  ...p,
});

export const override = (assignmentId: string, due: string, allDay = false): PersonalOverride => ({
  id: `o-${assignmentId}`,
  assignmentId,
  userId: 'me',
  overrideDueDate: due,
  allDay,
  seenClassDueDate: null,
});

const byId = <T extends { id: string }>(rows: T[]) =>
  Object.fromEntries(rows.map((r) => [r.id, r]));

/** One class 'c1' with 'me' + classmates, a teacher, one subject. */
export function data(p: {
  assignments?: Assignment[];
  completions?: Completion[];
  overrides?: PersonalOverride[];
  tasks?: PersonalTask[];
  memberships?: Membership[];
}): EntityData {
  const memberships = p.memberships ?? [
    member('me'),
    member('amy'),
    member('bo', 'STUDENT_MANAGER'),
    member('cy'),
    member('teach', 'TEACHER'),
  ];
  return {
    users: byId(['me', 'amy', 'bo', 'cy', 'teach'].map((id) => user(id))),
    classes: {
      c1: {
        id: 'c1',
        name: 'Class 1',
        code: 'K7Q4MX',
        ownerId: 'teach',
        archived: false,
        createdAt: at(-30),
      },
    },
    subjects: { s1: { id: 's1', classId: 'c1', name: 'Math', color: 'blue', sortOrder: 0 } },
    memberships: byId(memberships),
    assignments: byId(p.assignments ?? []),
    completions: byId(p.completions ?? []),
    overrides: byId(p.overrides ?? []),
    personalTasks: byId(p.tasks ?? []),
  };
}
