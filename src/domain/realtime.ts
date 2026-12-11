// Channel routing for realtime events. Completion identities never go on the class channel,
// so students and managers can't receive who completed what.
import type { Channel, ID, RealtimeEvent } from './types';

export function channelsFor(event: RealtimeEvent): Channel[] {
  switch (event.type) {
    case 'TASK_COMPLETED':
      return [`class:${event.classId}:teacher`, `user:${event.completion.userId}`];
    case 'TASK_UNCOMPLETED':
      return [`class:${event.classId}:teacher`, `user:${event.userId}`];
    case 'PERSONAL_TASK_UPSERTED':
      return [`user:${event.task.userId}`];
    case 'PERSONAL_TASK_DELETED':
    case 'OVERRIDE_CLEARED':
    case 'NOTICE_DISMISSED':
    case 'PLAN_REMOVED':
      return [`user:${event.userId}`];
    case 'PLAN_SET':
      return [`user:${event.block.userId}`];
    case 'OVERRIDE_SET':
      return [`user:${event.override.userId}`];
    case 'USER_UPDATED':
      return [`user:${event.user.id}`];
    // The member hears about their own membership before they subscribe to the class.
    case 'MEMBERSHIP_UPDATED':
      return [`class:${event.classId}`, `user:${event.membership.userId}`];
    case 'MEMBERSHIP_REMOVED':
      return [`class:${event.classId}`, `user:${event.userId}`];
    case 'CLASS_CREATED':
      return [`user:${event.membership.userId}`];
    // Requests are between the staff member and the class's teachers.
    case 'COTEACHER_REQUESTED':
      return [`class:${event.classId}:teacher`, `user:${event.request.userId}`];
    case 'COTEACHER_REQUEST_RESOLVED':
      return [`class:${event.classId}:teacher`, `user:${event.userId}`];
    default:
      return [`class:${event.classId}`];
  }
}

/** The channels a member listens to: their own, each class's, and the teacher channel where they teach. */
export function channelsForMember(
  userId: ID,
  memberships: { classId: ID; teaches: boolean }[],
): Channel[] {
  return [
    `user:${userId}`,
    ...memberships.flatMap(({ classId, teaches }): Channel[] =>
      teaches ? [`class:${classId}`, `class:${classId}:teacher`] : [`class:${classId}`],
    ),
  ];
}
