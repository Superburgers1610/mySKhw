import { channelsFor } from '@/domain/realtime';
import type { Channel, EventEnvelope, RealtimeEvent } from '@/domain/types';
import { now } from '@/lib/clock';
import { newId } from '@/lib/id';
import type { RealtimeChannel } from '@supabase/supabase-js';
import type { Database } from '@/types/database';
import * as m from '../data/mappers';
import { createClient } from '../supabase';
import type { MockControls, RealtimeService } from '.';

type Handler = (e: EventEnvelope) => void;
type Db = ReturnType<typeof createClient>;

/** Supabase answers { error }; a write that failed must reject so the store rolls back. */
function check<T extends { error: { message: string } | null }>(res: T): T {
  if (res.error) throw new Error(res.error.message);
  return res;
}

/**
 * The one write path with the real backend (rule 4): each change event becomes the matching
 * database write, row-level security decides whether it's allowed, and only then is it delivered
 * to this client's subscribers. Returns the event to deliver (the server may correct it, e.g. a
 * new class code), or throws.
 * Joining, creating a class and co-teachers go through RPCs from the store (serverActions);
 * other people's changes arrive by Broadcast (teachers) or the store's check (everyone).
 */
export async function write(db: Db, event: RealtimeEvent): Promise<RealtimeEvent> {
  switch (event.type) {
    case 'ASSIGNMENT_CREATED':
    case 'ASSIGNMENT_UPDATED': // also the undo of a delete: the upsert clears deleted_at
      check(await db.from('assignments').upsert(m.fromAssignment(event.assignment)));
      return event;
    case 'ASSIGNMENT_DELETED':
      check(
        await db
          .from('assignments')
          .update({ deleted_at: now().toISOString() })
          .eq('id', event.assignmentId),
      );
      return event;
    case 'TASK_COMPLETED':
      // The database sets who from the session, and keeps this time when it's plausible: an undo
      // restores the original time, an offline check-off keeps when it happened.
      check(
        await db.from('completions').upsert(
          {
            assignment_id: event.completion.assignmentId,
            user_id: event.completion.userId,
            class_id: event.classId,
            completed_at: event.completion.completedAt || undefined,
          },
          { ignoreDuplicates: true },
        ),
      );
      return event;
    case 'TASK_UNCOMPLETED':
      check(
        await db
          .from('completions')
          .delete()
          .eq('assignment_id', event.assignmentId)
          .eq('user_id', event.userId),
      );
      return event;
    case 'PERSONAL_TASK_UPSERTED':
      check(await db.from('personal_tasks').upsert(m.fromPersonalTask(event.task)));
      return event;
    case 'PERSONAL_TASK_DELETED':
      check(await db.from('personal_tasks').delete().eq('id', event.taskId));
      return event;
    case 'OVERRIDE_SET':
      check(await db.from('personal_overrides').upsert(m.fromOverride(event.override)));
      return event;
    case 'NOTICE_DISMISSED':
      check(
        await db
          .from('notice_dismissals')
          .upsert(
            { user_id: event.userId, assignment_id: event.assignmentId },
            { ignoreDuplicates: true },
          ),
      );
      return event;
    case 'OVERRIDE_CLEARED':
      check(
        await db
          .from('personal_overrides')
          .delete()
          .eq('assignment_id', event.assignmentId)
          .eq('user_id', event.userId),
      );
      return event;
    case 'PLAN_SET':
      check(await db.from('plan_blocks').upsert(m.fromPlanBlock(event.block)));
      return event;
    case 'PLAN_REMOVED':
      check(await db.from('plan_blocks').delete().eq('id', event.blockId));
      return event;
    case 'SUBJECT_CREATED':
      check(await db.from('subjects').insert(m.fromSubject(event.subject)));
      return event;
    case 'SUBJECTS_UPDATED': {
      // A removed subject's items move to event.reassignTo in the same call. The server also moves the ones this device never loaded (older than a month, or deleted).
      const { data } = check(await db.from('subjects').select('id').eq('class_id', event.classId));
      const kept = new Set(event.subjects.map((s) => s.id));
      for (const { id } of data ?? [])
        if (!kept.has(id))
          // The generated type misses that p_reassign_to may be null.
          check(
            await db.rpc('remove_subject', {
              p_subject: id,
              p_reassign_to: (event.reassignTo ?? null) as unknown as string,
            }),
          );
      check(await db.from('subjects').upsert(event.subjects.map(m.fromSubject)));
      return event;
    }
    case 'TIMETABLE_UPDATED':
      // One transaction; two overlapping saves of a class run one after the other.
      check(await db.rpc('save_timetable', m.fromTimetable(event.classId, event)));
      return event;
    case 'MEMBERSHIP_UPDATED': {
      // Promote or demote. New members arrive through RPCs (serverActions).
      const { classId, userId, role } = event.membership;
      if (event.restore) {
        // The undo of a removal: the server puts back the membership, check-offs and due dates.
        check(await db.rpc('restore_member', { p_class: classId, p_user: userId }));
        return event;
      }
      if (role === 'TEACHER') throw new Error('co-teachers are added through add_coteacher');
      // set_manager only changes someone who is still a member, and says nothing when they
      // aren't: undoing a removal must fail out loud, not look like it worked.
      const still = check(await db.from('memberships').select('id').eq('id', event.membership.id));
      if (!still.data?.length) throw new Error('not a member');
      check(
        await db.rpc('set_manager', {
          p_class: classId,
          p_user: userId,
          p_is_manager: role === 'STUDENT_MANAGER',
        }),
      );
      return event;
    }
    case 'MEMBERSHIP_REMOVED': {
      // Remove someone or leave; RLS refuses what the role may not do, so check it happened.
      const { data } = check(
        await db.from('memberships').delete().eq('id', event.membershipId).select('id'),
      );
      if (!data?.length) throw new Error('not allowed');
      return event;
    }
    case 'CLASS_UPDATED': {
      const c = event.classRoom;
      if (event.code) {
        // A new code, or its undo (owner): the server picks the code, and the app shows it. Only
        // the flag decides, so archiving from a device with an old code never makes a new one.
        const res = check(
          await db.rpc(event.code === 'new' ? 'regenerate_code' : 'restore_code', {
            p_class: c.id,
          }),
        );
        return { ...event, classRoom: { ...c, code: res.data! } };
      }
      check(
        await db
          .from('classes')
          .update({ name: c.name, school_year: c.schoolYear ?? null, archived: c.archived })
          .eq('id', c.id),
      );
      return event;
    }
    case 'USER_UPDATED': {
      const u = event.user;
      check(
        await db
          .from('profiles')
          .update({ full_name: u.fullName, username: u.username, avatar_color: u.avatarColor })
          .eq('id', u.id),
      );
      return event;
    }
    case 'STATS_UPDATED': // counts are the server's own; nothing to write
      return event;
    case 'CLASS_CREATED':
    case 'COTEACHER_REQUESTED':
    case 'COTEACHER_REQUEST_RESOLVED':
      throw new Error(`${event.type} goes through an RPC`);
    default: {
      const unreachable: never = event;
      return unreachable;
    }
  }
}

type Row<T extends keyof Database['public']['Tables']> = Database['public']['Tables'][T]['Row'];

/**
 * A broadcast from the database triggers as the app's event. Rare changes (members, subjects,
 * timetable, class edits, requests, personal rows) only say "reload" (null here).
 */
export function fromBroadcast(topic: string, name: string, payload: Record<string, unknown>) {
  const classId = topic.split(':')[1]!;
  switch (name) {
    case 'ASSIGNMENT_CREATED':
    case 'ASSIGNMENT_UPDATED':
    case 'ASSIGNMENT_DELETED': {
      const row = payload.assignment as Row<'assignments'>;
      return row.deleted_at
        ? ({ type: 'ASSIGNMENT_DELETED', classId: row.class_id, assignmentId: row.id } as const)
        : ({
            type: 'ASSIGNMENT_UPDATED',
            classId: row.class_id,
            assignment: m.toAssignment(row),
          } as const);
    }
    case 'STATS_UPDATED':
      return {
        type: 'STATS_UPDATED',
        classId,
        assignmentId: payload.assignmentId as string,
        count: payload.count as number,
      } as const;
    case 'TASK_COMPLETED': {
      const row = payload as unknown as Row<'completions'>;
      return {
        type: 'TASK_COMPLETED',
        classId: row.class_id,
        completion: m.toCompletion(row),
        counted: true, // the database sends the class's count itself (STATS_UPDATED)
      } as const;
    }
    case 'TASK_UNCOMPLETED': {
      const row = payload as unknown as Row<'completions'>;
      return {
        type: 'TASK_UNCOMPLETED',
        classId: row.class_id,
        assignmentId: row.assignment_id,
        userId: row.user_id,
        counted: true,
      } as const;
    }
    default:
      return null;
  }
}

/** Leave the channels after 60 s hidden. */
const HIDDEN_MS = 60_000;

/**
 * Real backend: writes go to Supabase, then reach this client's own subscribers; other people's
 * changes arrive on private Broadcast channels that row-level security guards (a student can't
 * join a class's teacher channel).
 */
export function createSupabaseRealtime(): RealtimeService & MockControls {
  const db = createClient();
  const handlers = new Map<Channel, Set<Handler>>();
  const live = new Map<Channel, RealtimeChannel>();
  let resync = () => {};
  let hiddenTimer: ReturnType<typeof setTimeout> | undefined;
  let asleep = false;
  // Free plan: only teachers hold a connection; everyone else still gets their own changes here
  // and catches up with the store's periodic check (store/index.ts, refreshFromServer).
  let online = true;

  const toHandlers = (channel: Channel, event: RealtimeEvent, origin: 'local' | 'remote') => {
    const envelope: EventEnvelope = {
      id: newId(),
      channel,
      event,
      origin,
      sentAt: now().toISOString(),
    };
    handlers.get(channel)?.forEach((h) => h(envelope));
  };
  const deliver = (event: RealtimeEvent, origin: 'local' | 'remote') => {
    for (const channel of channelsFor(event)) toHandlers(channel, event, origin);
  };

  // Several broadcasts in a burst (a timetable save) become one reload.
  let pending: ReturnType<typeof setTimeout> | undefined;
  const reload = () => {
    clearTimeout(pending);
    pending = setTimeout(() => resync(), 300);
  };

  const open = async (channel: Channel) => {
    if (live.has(channel) || asleep || !online) return;
    const ch = db
      .channel(channel, { config: { private: true } })
      .on('broadcast', { event: '*' }, ({ event, payload }) => {
        const e = fromBroadcast(channel, event, payload ?? {});
        if (e) toHandlers(channel, e, 'remote');
        else reload();
      });
    live.set(channel, ch); // before the await, so a second subscribe doesn't open it twice
    await db.realtime.setAuth(); // private channels check the user's token
    if (live.get(channel) !== ch) return; // closed meanwhile
    // Over the connection quota or offline, the store's periodic check keeps the data current.
    ch.subscribe();
  };
  const close = (channel: Channel) => {
    const ch = live.get(channel);
    if (ch) void db.removeChannel(ch);
    live.delete(channel);
  };

  if (typeof document !== 'undefined')
    document.addEventListener('visibilitychange', () => {
      clearTimeout(hiddenTimer);
      if (document.visibilityState === 'hidden') {
        hiddenTimer = setTimeout(() => {
          asleep = true;
          [...live.keys()].forEach(close);
        }, HIDDEN_MS);
      } else if (asleep) {
        asleep = false;
        if (!online) return; // the store's check catches up (refreshFromServer)
        // Back after a while: catch up, then listen again.
        resync();
        handlers.forEach((set, channel) => set.size && void open(channel));
      }
    });

  return {
    subscribe(channel, handler) {
      let set = handlers.get(channel);
      if (!set) handlers.set(channel, (set = new Set()));
      set.add(handler);
      void open(channel);
      return () => {
        set.delete(handler);
        if (!set.size) close(channel);
      };
    },
    async emit(event, { origin = 'local' } = {}) {
      deliver(origin === 'local' ? await write(db, event) : event, origin);
    },
    onResync(fn) {
      resync = fn;
    },
    setLive(on) {
      if (on === online) return;
      online = on;
      if (on) handlers.forEach((set, channel) => set.size && void open(channel));
      else [...live.keys()].forEach(close);
    },
    configure() {}, // the Dev Tool's network knobs are mock-only
  };
}
