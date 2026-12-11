import { NextResponse, type NextRequest } from 'next/server';
import { now } from '@/lib/clock';
import { enqueueFull, syncUser } from '@/server/calendarSync';
import { createAdminClient } from '@/server/supabase/admin';
import { beat, isCron } from '@/server/cron';

export const maxDuration = 60;
/** Stop starting new users after this, well inside the function limit. */
const BUDGET_MS = 40_000;

/**
 * Google Calendar sync worker, run every minute by pg_cron with the cron secret. Claims the queued
 * changes, syncs each user once, and requeues what didn't finish (failures back off).
 */
export async function POST(request: NextRequest) {
  if (!isCron(request)) return new NextResponse(null, { status: 401 });
  const started = now().getTime();
  const db = createAdminClient();
  const { data: jobs, error } = await db.rpc('claim_calendar_jobs', { p_limit: 200 });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  await beat(db, 'calendar-sync');

  const attempts = new Map<string, number>();
  for (const j of jobs ?? [])
    attempts.set(j.user_id, Math.max(attempts.get(j.user_id) ?? 0, j.attempts));
  let synced = 0;
  for (const [userId, tries] of attempts) {
    if (now().getTime() - started > BUDGET_MS) {
      await enqueueFull(db, userId);
      continue;
    }
    try {
      if ((await syncUser(db, userId)) === 'more') await enqueueFull(db, userId);
      else synced++;
    } catch {
      // Rate limits and outages: back off 1, 2, 4, 8, 16 minutes, then every 16.
      const next = Math.min(tries + 1, 5);
      await db.from('calendar_sync_queue').upsert({
        user_id: userId,
        source_type: 'full',
        source_id: userId,
        attempts: next,
        next_attempt_at: new Date(now().getTime() + 2 ** next * 30_000).toISOString(),
      });
    }
  }
  return NextResponse.json({ users: attempts.size, synced });
}
