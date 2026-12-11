// @vitest-environment node
// The Free-plan loading against the LOCAL Supabase; skipped when it isn't running.
import { createClient } from '@supabase/supabase-js';
import { describe, expect, it, vi } from 'vitest';
import type { Database } from '@/types/database';

const URL = process.env.SUPABASE_TEST_URL ?? 'http://127.0.0.1:54321';
const KEY = process.env.SUPABASE_TEST_KEY ?? 'sb_publishable_ACJWlzQHlZjBrEguHvfOxg_3BJgxAaH';
const running = await fetch(`${URL}/auth/v1/health`).then(
  (r) => r.ok,
  () => false,
);

// The data service reads through whichever client the test signs in.
let current: ReturnType<typeof createClient<Database>>;
vi.mock('../supabase', () => ({ createClient: () => current, USE_SUPABASE: true }));
const data = await import('.');

async function as(email: string) {
  const db = createClient<Database>(URL, KEY, { auth: { persistSession: false } });
  const creds = { email, password: 'local-test-only' };
  if ((await db.auth.signInWithPassword(creds)).error) {
    const up = await db.auth.signUp(creds);
    if (up.error) throw up.error;
  }
  return { db, id: (await db.auth.getUser()).data.user!.id };
}

const daysFromNow = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);

describe.skipIf(!running)('loading on the Free plan (local)', () => {
  it('loads 30 days of history, notices changes and refreshes counts', async () => {
    const teacher = await as('alvarez.m@school.ac.th');
    const student = await as(`s${Date.now()}@school.ac.th`);
    const { data: cls } = await teacher.db.rpc('create_class', {
      p_name: 'Sync test class',
      p_school_year: '2026-27',
      p_subjects: [{ name: 'Math', color: 'blue' }],
    });
    await student.db.rpc('join_class', { p_code: cls!.code });
    const { data: subject } = await teacher.db
      .from('subjects')
      .select('id')
      .eq('class_id', cls!.id)
      .single();
    const post = async (title: string, dueOn: string | null) => {
      const { data: row, error } = await teacher.db
        .from('assignments')
        .insert({
          class_id: cls!.id,
          subject_id: subject!.id,
          title,
          type: 'HOMEWORK',
          workload: 2,
          due_on: dueOn,
          created_by: teacher.id,
        })
        .select('id')
        .single();
      if (error) throw error;
      return row.id;
    };
    const old = await post('Old', daysFromNow(-45));
    const recent = await post('Recent', daysFromNow(-3));
    const undated = await post('Undated', null);

    current = student.db;
    const before = await data.syncVersions();
    const snap = (await data.loadSnapshot())!;
    expect(Object.keys(snap.assignments)).toEqual(expect.arrayContaining([recent, undated]));
    expect(snap.assignments[old]).toBeUndefined();

    // A classmate checking off doesn't stamp the class; the count comes with the light refresh.
    const mate = await as(`m${Date.now()}@school.ac.th`);
    await mate.db.rpc('join_class', { p_code: cls!.code });
    const afterJoin = await data.syncVersions(); // a new member does stamp the class
    await mate.db.from('completions').insert({ assignment_id: recent, user_id: mate.id } as never);
    expect(await data.syncVersions()).toBe(afterJoin);
    expect((await data.loadStats())[recent]).toBe(1);
    expect((await data.loadStats())[old]).toBeUndefined();

    // A new item does stamp it.
    await post('New', daysFromNow(2));
    expect(await data.syncVersions()).not.toBe(afterJoin);
    expect(afterJoin).not.toBe(before);

    // The student's own check-off stamps their row (another device of theirs reloads).
    const mine = await data.syncVersions();
    await student.db
      .from('completions')
      .insert({ assignment_id: recent, user_id: student.id } as never);
    expect(await data.syncVersions()).not.toBe(mine);
  });
});
