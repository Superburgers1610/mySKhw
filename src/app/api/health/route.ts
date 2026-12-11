import { NextResponse } from 'next/server';
import { now } from '@/lib/clock';
import { createAdminClient } from '@/server/supabase/admin';

export const dynamic = 'force-dynamic';

/** The reminders job runs every minute; five quiet minutes means it stopped. */
const REMINDERS_MAX_MS = 5 * 60_000;
/** Calendar sync only runs when there is work; work waiting this long means it stopped. */
const QUEUE_MAX_MS = 10 * 60_000;

/**
 * Health check for an uptime monitor: 200 when the database answers, the reminders job ran
 * recently and no calendar sync work is stuck; 503 otherwise. Answers yes/no per check only.
 */
export async function GET() {
  const t = now().getTime();
  let db = false;
  let reminders = false;
  let calendar = false;
  try {
    const admin = createAdminClient();
    const [beats, stuck] = await Promise.all([
      admin.from('cron_heartbeats').select().eq('name', 'reminders').maybeSingle(),
      admin
        .from('calendar_sync_queue')
        .select('user_id', { count: 'exact', head: true })
        .lt('next_attempt_at', new Date(t - QUEUE_MAX_MS).toISOString())
        .lt('attempts', 5),
    ]);
    db = !beats.error && !stuck.error;
    reminders = !!beats.data && t - Date.parse(beats.data.ran_at) < REMINDERS_MAX_MS;
    calendar = !stuck.error && !stuck.count;
  } catch {
    // db stays false
  }
  const ok = db && reminders && calendar;
  return NextResponse.json(
    { ok, db, reminders, calendar },
    { status: ok ? 200 : 503, headers: { 'Cache-Control': 'no-store' } },
  );
}
