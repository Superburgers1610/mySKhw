import { NextResponse } from 'next/server';
import { enqueueFull, syncUser } from '@/server/calendarSync';
import { createAdminClient } from '@/server/supabase/admin';
import { tooMany } from '@/server/rateLimit';
import { crossSite } from '@/server/origin';
import { createClient } from '@/server/supabase/server';

export const maxDuration = 60;

/** "Sync now": runs the user's sync right away; a big first sync finishes on the cron. */
export async function POST(request: Request) {
  const blocked = crossSite(request);
  if (blocked) return blocked;
  const { data } = await (await createClient()).auth.getUser();
  if (!data.user) return new NextResponse(null, { status: 401 });
  const db = createAdminClient();
  // Each run can write up to 150 events to Google.
  const limited = await tooMany(db, `resync:${data.user.id}`, 10, 60);
  if (limited) return limited;
  try {
    const result = await syncUser(db, data.user.id);
    if (result === 'more') await enqueueFull(db, data.user.id);
    return NextResponse.json({ result });
  } catch {
    return NextResponse.json({ result: 'error' }, { status: 502 });
  }
}
