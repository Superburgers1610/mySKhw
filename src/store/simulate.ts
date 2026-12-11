// Dev Tool event simulator: what other people do, sent as remote events through the realtime
// service so the store applies them like real ones.
// Peer check-offs follow completion privacy: the completion goes to the teacher channel and the
// classmate's own channel; everyone else only gets the new count (STATS_UPDATED on the class channel).
import { fromInputs, dayKeyFrom } from '@/domain/dates';
import { isTask } from '@/domain/feed';
import { isEligibleRole } from '@/domain/permissions';
import type { Assignment, ID, ItemType, RealtimeEvent } from '@/domain/types';
import { now } from '@/lib/clock';
import { newId } from '@/lib/id';
import { realtime } from '@/services/realtime';
import type { AppState, SimulatedEvent } from './index';
import { MAIN_CLASS_ID } from './demo';

const NEW_ITEMS: [string, ItemType, 1 | 2 | 3][] = [
  ['Cell diagram worksheet', 'HOMEWORK', 2],
  ['Reading log, chapter 5', 'HOMEWORK', 1],
  ['Lab safety quiz', 'QUIZ', 2],
  ['Vocabulary set 8', 'HOMEWORK', 1],
  ['Essay draft 2', 'HOMEWORK', 3],
];

const pick = <T>(list: T[]): T | undefined => list[Math.floor(Math.random() * list.length)];
const remote = (e: RealtimeEvent) => void realtime.emit(e, { origin: 'remote' });

export function simulateEvent(s: AppState, kind: SimulatedEvent): Assignment | null {
  const t = now();
  const classId = s.ui.activeClassId ?? MAIN_CLASS_ID;
  const members = Object.values(s.memberships).filter((m) => m.classId === classId);
  const classmates = members
    .filter((m) => isEligibleRole(m.role) && m.userId !== s.session.userId)
    .map((m) => m.userId);
  const manager = members.find((m) => m.role === 'STUDENT_MANAGER')?.userId ?? classmates[0]!;
  const tasks = Object.values(s.assignments).filter(
    (a) => a.classId === classId && isTask(a) && (!a.dueDate || new Date(a.dueDate) > t),
  );
  const doneBy = (id: ID) =>
    new Set(
      Object.values(s.completions)
        .filter((c) => c.assignmentId === id)
        .map((c) => c.userId),
    );
  const eligible = members.filter((m) => isEligibleRole(m.role)).length;
  const countOf = (id: ID) =>
    s.stats?.[id] ??
    [...doneBy(id)].filter((u) => members.some((m) => m.userId === u && isEligibleRole(m.role)))
      .length;

  switch (kind) {
    case 'peerCheck': {
      const a = pick(tasks.filter((x) => countOf(x.id) < eligible));
      const who = a && pick(classmates.filter((u) => !doneBy(a.id).has(u)));
      if (!a || !who) return null;
      remote({
        type: 'TASK_COMPLETED',
        classId,
        completion: { id: newId(), assignmentId: a.id, userId: who, completedAt: t.toISOString() },
      });
      remote({ type: 'STATS_UPDATED', classId, assignmentId: a.id, count: countOf(a.id) + 1 });
      return a;
    }
    case 'peerUncheck': {
      const a = pick(tasks.filter((x) => classmates.some((u) => doneBy(x.id).has(u))));
      const who = a && pick(classmates.filter((u) => doneBy(a.id).has(u)));
      if (!a || !who) return null;
      remote({ type: 'TASK_UNCOMPLETED', classId, assignmentId: a.id, userId: who });
      remote({
        type: 'STATS_UPDATED',
        classId,
        assignmentId: a.id,
        count: Math.max(0, countOf(a.id) - 1),
      });
      return a;
    }
    case 'newItem': {
      const subject = pick(Object.values(s.subjects).filter((x) => x.classId === classId));
      const [title, type, workload] = pick(NEW_ITEMS)!;
      const due = fromInputs(dayKeyFrom(t, 1 + Math.floor(Math.random() * 3)), '23:59');
      const assignment: Assignment = {
        id: newId(),
        classId,
        title,
        type,
        subjectId: subject?.id ?? null,
        dueDate: due.due,
        allDay: due.allDay,
        workload,
        createdBy: manager,
        createdAt: t.toISOString(),
      };
      remote({ type: 'ASSIGNMENT_CREATED', classId, assignment });
      return assignment;
    }
    case 'dueChange': {
      const a = pick(tasks.filter((x) => x.dueDate));
      if (!a?.dueDate) return null;
      const days = (1 + Math.floor(Math.random() * 3)) * (Math.random() < 0.5 ? -1 : 1);
      const moved = new Date(new Date(a.dueDate).getTime() + days * 86_400_000).toISOString();
      const assignment = {
        ...a,
        dueDate: moved,
        updatedBy: manager,
        updatedAt: t.toISOString(),
      };
      remote({ type: 'ASSIGNMENT_UPDATED', classId, assignment });
      return assignment;
    }
    case 'delete': {
      const a = pick(tasks);
      if (!a) return null;
      remote({ type: 'ASSIGNMENT_DELETED', classId, assignmentId: a.id });
      return a;
    }
  }
}
