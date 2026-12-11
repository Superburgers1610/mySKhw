import 'server-only';
import { buildFeedItems } from '@/domain/feed';
import { all } from '@/lib/all';
import type { Assignment, Subject } from '@/domain/types';
import * as m from '@/services/data/mappers';
import type { createAdminClient } from './supabase/admin';

// The mappers read dates in the process's zone; serverless runs on UTC.
// One time zone (Asia/Bangkok); use classes.timezone if the app ever spans zones.
process.env.TZ = 'Asia/Bangkok';
export const SCHOOL_TZ = 'Asia/Bangkok';

const byId = <T extends { id: string }>(rows: T[]) =>
  Object.fromEntries(rows.map((r) => [r.id, r]));

/**
 * One user's feed: their classes' items with personal dates, their tasks, announcements and
 * plan blocks.
 */
export async function loadUserFeed(db: ReturnType<typeof createAdminClient>, userId: string) {
  const { data: memberships } = await db.from('memberships').select().eq('user_id', userId);
  const classIds = (memberships ?? []).map((r) => r.class_id);
  // A teacher of many classes, or a year of items, passes the 1,000-row cap.
  const [classes, subjects, assignments, completions, overrides, tasks, blocks] = await Promise.all(
    [
      all((a, b) => db.from('classes').select().in('id', classIds).order('id').range(a, b)),
      all((a, b) => db.from('subjects').select().in('class_id', classIds).order('id').range(a, b)),
      all((a, b) =>
        db
          .from('assignments')
          .select()
          .in('class_id', classIds)
          .is('deleted_at', null)
          .order('id')
          .range(a, b),
      ),
      all((a, b) =>
        db.from('completions').select().eq('user_id', userId).order('assignment_id').range(a, b),
      ),
      all((a, b) =>
        db
          .from('personal_overrides')
          .select()
          .eq('user_id', userId)
          .order('assignment_id')
          .range(a, b),
      ),
      all((a, b) =>
        db.from('personal_tasks').select().eq('user_id', userId).order('id').range(a, b),
      ),
      all((a, b) => db.from('plan_blocks').select().eq('user_id', userId).order('id').range(a, b)),
    ],
  );
  const data = {
    users: {},
    classes: byId(classes.map(m.toClass)),
    subjects: byId(subjects.map(m.toSubject)),
    memberships: byId((memberships ?? []).map(m.toMembership)),
    assignments: byId(assignments.map(m.toAssignment)),
    completions: byId(completions.map(m.toCompletion)),
    overrides: byId(overrides.map(m.toOverride)),
    personalTasks: byId(tasks.map(m.toPersonalTask)),
  };
  const active = new Set(
    Object.values(data.classes)
      .filter((c) => !c.archived)
      .map((c) => c.id),
  );
  const announcements: { assignment: Assignment; subject: Subject | null }[] = Object.values(
    data.assignments,
  )
    .filter((a) => a.type === 'ANNOUNCEMENT' && active.has(a.classId))
    .map((a) => ({
      assignment: a,
      subject: a.subjectId ? (data.subjects[a.subjectId] ?? null) : null,
    }));
  return { items: buildFeedItems(data, userId), announcements, blocks: blocks.map(m.toPlanBlock) };
}
