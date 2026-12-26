// @vitest-environment node
// The real write path against the LOCAL Supabase (`npx supabase start`, then npm run db:test:app).
// Skipped when no local Supabase is running, so `npm test` never needs a database.
import { createClient } from '@supabase/supabase-js';
import { NextRequest } from 'next/server';
import { describe, expect, it, vi } from 'vitest';
import type { Assignment, RealtimeEvent } from '@/domain/types';
import type { Database } from '@/types/database';
import { fromBroadcast, write } from './supabase';

// The local stack's fixed development address and publishable key (never the hosted project).
const URL = process.env.SUPABASE_TEST_URL ?? 'http://127.0.0.1:54321';
const KEY = process.env.SUPABASE_TEST_KEY ?? 'sb_publishable_ACJWlzQHlZjBrEguHvfOxg_3BJgxAaH';
// The local stack's secret key (from `npx supabase status`), for the tests that use the admin client.
// Those tests are skipped without it.
const SECRET = process.env.SUPABASE_TEST_SECRET_KEY;
vi.mock('server-only', () => ({}));
const running = await fetch(`${URL}/auth/v1/health`).then(
  (r) => r.ok,
  () => false,
);

/** A signed-in client for a local test account (created on first use; the seed makes it staff). */
async function as(email: string) {
  const db = createClient<Database>(URL, KEY, { auth: { persistSession: false } });
  const creds = { email, password: 'local-test-only' };
  const signIn = await db.auth.signInWithPassword(creds);
  if (signIn.error) {
    const up = await db.auth.signUp(creds);
    if (up.error) throw up.error;
  }
  const { data } = await db.auth.getUser();
  return { db, id: data.user!.id };
}

const run = (db: Awaited<ReturnType<typeof as>>['db'], e: RealtimeEvent) => write(db as never, e);

describe.skipIf(!running)('writes through Supabase (local)', () => {
  it('posts, checks off, overrides, promotes, re-codes and edits the timetable', async () => {
    const teacher = await as('alvarez.m@school.ac.th');
    const student = await as(`s${Date.now()}@school.ac.th`);

    const { data: cls } = await teacher.db.rpc('create_class', {
      p_name: 'DB test class',
      p_school_year: '2026-27',
      p_subjects: [{ name: 'Math', color: 'blue' }],
    });
    const classId = cls!.id;
    const { data: joined } = await student.db.rpc('join_class', { p_code: cls!.code });
    expect(joined).toMatchObject({ kind: 'joined' });
    const { data: subject } = await teacher.db
      .from('subjects')
      .select('id')
      .eq('class_id', classId)
      .single();

    // A teacher posts an item (optimistic id from the app)
    const item: Assignment = {
      id: crypto.randomUUID(),
      classId,
      title: 'Worksheet',
      type: 'HOMEWORK',
      subjectId: subject!.id,
      dueDate: '2026-10-01T08:30:00.000Z',
      allDay: false,
      workload: 2,
      createdBy: teacher.id,
      createdAt: new Date().toISOString(),
    };
    await run(teacher.db, { type: 'ASSIGNMENT_CREATED', classId, assignment: item });
    const { data: row } = await student.db.from('assignments').select().eq('id', item.id).single();
    expect(row).toMatchObject({
      due_on: '2026-10-01',
      due_time: '15:30:00',
      created_by: teacher.id,
    });

    // The student checks it off; the count moves; unchecking moves it back
    const completion = { id: 'x', assignmentId: item.id, userId: student.id, completedAt: '' };
    await run(student.db, { type: 'TASK_COMPLETED', classId, completion });
    const count = async () =>
      (await student.db.from('assignment_stats').select().eq('assignment_id', item.id).single())
        .data!.completion_count;
    expect(await count()).toBe(1);
    await run(student.db, {
      type: 'TASK_UNCOMPLETED',
      classId,
      assignmentId: item.id,
      userId: student.id,
    });
    expect(await count()).toBe(0);

    // Teachers never check off: the write rejects, so the app rolls back
    await expect(
      run(teacher.db, {
        type: 'TASK_COMPLETED',
        classId,
        completion: { ...completion, userId: teacher.id },
      }),
    ).rejects.toThrow();

    // A personal due date and a personal task
    await run(student.db, {
      type: 'OVERRIDE_SET',
      override: {
        id: 'o',
        assignmentId: item.id,
        userId: student.id,
        overrideDueDate: '2026-10-02T17:00:00.000Z',
        allDay: true,
        seenClassDueDate: item.dueDate,
      },
    });
    const task = {
      id: crypto.randomUUID(),
      userId: student.id,
      title: 'Buy paper',
      dueDate: null,
      allDay: true,
      workload: 1 as const,
      isCompleted: false,
      createdAt: new Date().toISOString(),
    };
    await run(student.db, { type: 'PERSONAL_TASK_UPSERTED', task });
    expect((await student.db.from('personal_tasks').select().eq('id', task.id)).data).toHaveLength(
      1,
    );
    // ...plans time for it, moves it, and takes it off the plan
    const block = {
      id: crypto.randomUUID(),
      userId: student.id,
      taskId: task.id,
      day: '2030-01-10',
      start: 960,
      minutes: 30,
    };
    await run(student.db, { type: 'PLAN_SET', block });
    await run(student.db, { type: 'PLAN_SET', block: { ...block, start: 1020 } });
    expect(
      (await student.db.from('plan_blocks').select('start_min').eq('id', block.id)).data,
    ).toEqual([{ start_min: 1020 }]);
    expect((await teacher.db.from('plan_blocks').select().eq('id', block.id)).data).toEqual([]);
    await run(student.db, { type: 'PLAN_REMOVED', userId: student.id, blockId: block.id });
    expect((await student.db.from('plan_blocks').select().eq('id', block.id)).data).toEqual([]);
    await run(student.db, { type: 'PERSONAL_TASK_DELETED', userId: student.id, taskId: task.id });
    expect((await student.db.from('personal_tasks').select().eq('id', task.id)).data).toHaveLength(
      0,
    );

    // The teacher makes the student a manager
    const { data: membership } = await teacher.db
      .from('memberships')
      .select()
      .eq('class_id', classId)
      .eq('user_id', student.id)
      .single();
    await run(teacher.db, {
      type: 'MEMBERSHIP_UPDATED',
      classId,
      membership: {
        id: membership!.id,
        classId,
        userId: student.id,
        role: 'STUDENT_MANAGER',
        joinedAt: membership!.joined_at,
      },
    });
    const role = (
      await teacher.db.from('memberships').select('role').eq('id', membership!.id).single()
    ).data!.role;
    expect(role).toBe('STUDENT_MANAGER');

    // A new code comes from the server, and the app is told the server's code
    const classRoom = {
      id: classId,
      name: cls!.name,
      code: 'ZZZZZZ',
      ownerId: teacher.id,
      archived: false,
      createdAt: cls!.created_at,
    };
    const corrected = await run(teacher.db, {
      type: 'CLASS_UPDATED',
      classId,
      classRoom,
      code: 'new',
    });
    const { data: after } = await teacher.db
      .from('classes')
      .select('code')
      .eq('id', classId)
      .single();
    expect(corrected).toMatchObject({ classRoom: { code: after!.code } });
    expect(after!.code).not.toBe(cls!.code);

    // Its undo brings the printed code back, not a third one
    const undone = await run(teacher.db, {
      type: 'CLASS_UPDATED',
      classId,
      classRoom: { ...classRoom, code: cls!.code },
      code: 'restore',
    });
    expect(undone).toMatchObject({ classRoom: { code: cls!.code } });

    // The manager edits the timetable
    await run(student.db, {
      type: 'TIMETABLE_UPDATED',
      classId,
      slots: [
        {
          id: crypto.randomUUID(),
          classId,
          dayOfWeek: 1,
          periodNumber: 1,
          subjectId: subject!.id,
          roomNumber: '301',
        },
      ],
      bells: [{ classId, periodNumber: 1, start: '08:00', end: '08:50' }],
      settings: {
        classId,
        includeSaturday: true,
        includeSunday: false,
        shortDays: ['2026-12-30'],
      },
    });
    const { data: settings } = await student.db
      .from('timetable_settings')
      .select()
      .eq('class_id', classId);
    expect(settings).toMatchObject([{ include_saturday: true, short_days: ['2026-12-30'] }]);
    const { data: slots } = await student.db
      .from('timetable_slots')
      .select()
      .eq('class_id', classId);
    expect(slots).toMatchObject([{ room: '301', day_of_week: 1 }]);
    const { data: bells } = await student.db.from('bell_periods').select().eq('class_id', classId);
    expect(bells).toHaveLength(1);

    // Leaving: the student removes their own membership
    await run(student.db, {
      type: 'MEMBERSHIP_REMOVED',
      classId,
      membershipId: membership!.id,
      userId: student.id,
    });
    expect((await student.db.from('classes').select().eq('id', classId)).data).toHaveLength(0);
  });

  it('broadcasts reach members privately: counts to everyone, who checked off only to teachers', async () => {
    const teacher = await as('alvarez.m@school.ac.th');
    const student = await as(`s${Date.now()}b@school.ac.th`);
    const other = await as(`s${Date.now()}c@school.ac.th`);
    const { data: cls } = await teacher.db.rpc('create_class', {
      p_name: 'Live test class',
      p_school_year: '',
      p_subjects: [{ name: 'Math', color: 'blue' }],
    });
    const classId = cls!.id;
    for (const u of [student, other]) await u.db.rpc('join_class', { p_code: cls!.code });

    /** Listens on a private channel; resolves with its status and collects what arrives. */
    const listen = async (u: typeof student, topic: string) => {
      await u.db.realtime.setAuth();
      const heard: string[] = [];
      const status = await new Promise<string>((resolve) =>
        u.db
          .channel(topic, { config: { private: true } })
          .on('broadcast', { event: '*' }, ({ event, payload }) => {
            const e = fromBroadcast(topic, event, payload ?? {});
            heard.push(e ? e.type : event);
          })
          .subscribe((s) => s !== 'CLOSED' && resolve(s)),
      );
      return { status, heard };
    };
    const classChannel = await listen(student, `class:${classId}`);
    const teacherChannel = await listen(teacher, `class:${classId}:teacher`);
    const spying = await listen(student, `class:${classId}:teacher`);
    expect(classChannel.status).toBe('SUBSCRIBED');
    expect(teacherChannel.status).toBe('SUBSCRIBED');
    expect(spying.status).not.toBe('SUBSCRIBED'); // a student can't join the teacher channel

    const { data: subject } = await teacher.db
      .from('subjects')
      .select('id')
      .eq('class_id', classId)
      .single();
    const id = crypto.randomUUID();
    await run(teacher.db, {
      type: 'ASSIGNMENT_CREATED',
      classId,
      assignment: {
        id,
        classId,
        title: 'Live item',
        type: 'HOMEWORK',
        subjectId: subject!.id,
        dueDate: null,
        allDay: true,
        workload: 1,
        createdBy: teacher.id,
        createdAt: new Date().toISOString(),
      },
    });
    await run(other.db, {
      type: 'TASK_COMPLETED',
      classId,
      completion: { id: 'x', assignmentId: id, userId: other.id, completedAt: '' },
    });
    await new Promise((r) => setTimeout(r, 1500));

    expect(classChannel.heard).toContain('ASSIGNMENT_UPDATED');
    expect(classChannel.heard).toContain('STATS_UPDATED');
    expect(classChannel.heard).not.toContain('TASK_COMPLETED'); // never who did it
    expect(teacherChannel.heard).toContain('TASK_COMPLETED');
    await Promise.all([student, teacher, other].map((u) => u.db.removeAllChannels()));
  }, 20_000);

  it('serves the calendar link as .ics, and only for a valid token', async ({ skip }) => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = URL;
    if (!SECRET) return skip();
    process.env.SUPABASE_SECRET_KEY = SECRET;
    const { GET } = await import('@/app/api/calendar/feed/route');
    const teacher = await as('alvarez.m@school.ac.th');
    const student = await as(`s${Date.now()}d@school.ac.th`);
    const { data: cls } = await teacher.db.rpc('create_class', {
      p_name: 'Feed test class',
      p_school_year: '',
      p_subjects: [{ name: 'Math', color: 'blue' }],
    });
    await student.db.rpc('join_class', { p_code: cls!.code });
    const { data: subject } = await teacher.db
      .from('subjects')
      .select('id')
      .eq('class_id', cls!.id)
      .single();
    await teacher.db.from('assignments').insert({
      class_id: cls!.id,
      title: 'Feed worksheet',
      type: 'HOMEWORK',
      subject_id: subject!.id,
      due_on: '2099-01-01',
      workload: 2,
    });
    const { data: token } = await student.db.rpc('reset_calendar_token');
    const feed = (t: string) =>
      GET(new NextRequest(`http://localhost/api/calendar/feed?token=${t}`));

    const res = await feed(token!);
    expect(res.status).toBe(200);
    expect(await res.text()).toContain('Feed worksheet');
    expect((await feed('wrong')).status).toBe(404);
  });

  it('syncs to Google Calendar: creates, skips unchanged, removes completed', async ({ skip }) => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = URL;
    if (!SECRET) return skip();
    process.env.SUPABASE_SECRET_KEY = SECRET;
    process.env.GOOGLE_TOKEN_ENC_KEY = Buffer.alloc(32, 7).toString('base64');
    const { syncUser } = await import('@/server/calendarSync');
    const { createAdminClient } = await import('@/server/supabase/admin');
    const { encrypt, toBytea } = await import('@/server/google');
    const admin = createAdminClient();

    // Google, stubbed: token refresh, and the event calls recorded.
    const calls: string[] = [];
    const realFetch = globalThis.fetch;
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.startsWith('https://oauth2.googleapis.com/token'))
        return Response.json({ access_token: 'at', expires_in: 3600, scope: '' });
      if (url.startsWith('https://www.googleapis.com/')) {
        calls.push(`${init?.method} ${url.split('/calendar/v3')[1]}`);
        return init?.method === 'DELETE' ? new Response(null, { status: 204 }) : Response.json({});
      }
      return realFetch(input, init);
    }) as typeof fetch;

    try {
      const teacher = await as('alvarez.m@school.ac.th');
      const student = await as(`s${Date.now()}g@school.ac.th`);
      const { data: cls } = await teacher.db.rpc('create_class', {
        p_name: 'Sync test class',
        p_school_year: '',
        p_subjects: [{ name: 'Math', color: 'blue' }],
      });
      await student.db.rpc('join_class', { p_code: cls!.code });
      await admin.from('google_calendar_connections').insert({
        user_id: student.id,
        google_sub: 'g1',
        google_email: 'g@example.com',
        calendar_id: 'cal1',
      });
      const secret = encrypt('refresh');
      await admin.from('google_calendar_tokens').insert({
        user_id: student.id,
        refresh_token_ciphertext: toBytea(secret.ciphertext),
        refresh_token_iv: toBytea(secret.iv),
        key_id: secret.keyId,
        granted_scopes: [],
      });
      const { data: subject } = await teacher.db
        .from('subjects')
        .select('id')
        .eq('class_id', cls!.id)
        .single();
      const id = crypto.randomUUID();
      await run(teacher.db, {
        type: 'ASSIGNMENT_CREATED',
        classId: cls!.id,
        assignment: {
          id,
          classId: cls!.id,
          title: 'Synced worksheet',
          type: 'HOMEWORK',
          subjectId: subject!.id,
          dueDate: '2099-01-01T08:30:00.000Z',
          allDay: false,
          workload: 2,
          createdBy: teacher.id,
          createdAt: new Date().toISOString(),
        },
      });
      // The database queued the change for the connected student.
      const { data: queued } = await admin
        .from('calendar_sync_queue')
        .select()
        .eq('user_id', student.id);
      expect(queued?.some((q) => q.source_id === id)).toBe(true);

      expect(await syncUser(admin, student.id)).toBe('done');
      const eid = `msk${id.replace(/-/g, '')}`;
      expect(calls).toEqual(['POST /calendars/cal1/events']);
      calls.length = 0;
      expect(await syncUser(admin, student.id)).toBe('done');
      expect(calls).toEqual([]); // unchanged: Google isn't called

      await run(student.db, {
        type: 'TASK_COMPLETED',
        classId: cls!.id,
        completion: { id: 'x', assignmentId: id, userId: student.id, completedAt: '' },
      });
      await syncUser(admin, student.id);
      expect(calls).toEqual([`DELETE /calendars/cal1/events/${eid}`]);
      const { data: conn } = await admin
        .from('google_calendar_connections')
        .select()
        .eq('user_id', student.id)
        .single();
      expect(conn).toMatchObject({ status: 'active', last_error: null });
      expect(conn!.last_synced_at).not.toBeNull();
    } finally {
      globalThis.fetch = realFetch;
    }
  });

  it('reports health: 503 until the reminders job has run, then 200', async ({ skip }) => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = URL;
    if (!SECRET) return skip();
    process.env.SUPABASE_SECRET_KEY = SECRET;
    const { GET } = await import('@/app/api/health/route');
    const { createAdminClient } = await import('@/server/supabase/admin');
    const { beat } = await import('@/server/cron');
    const admin = createAdminClient();
    await admin.from('calendar_sync_queue').delete().neq('attempts', -1);
    await admin.from('cron_heartbeats').delete().eq('name', 'reminders');

    const down = await GET();
    expect(down.status).toBe(503);
    expect(await down.json()).toEqual({ ok: false, db: true, reminders: false, calendar: true });

    await beat(admin, 'reminders');
    const up = await GET();
    expect(up.status).toBe(200);
    expect(await up.json()).toEqual({ ok: true, db: true, reminders: true, calendar: true });
  });
});
