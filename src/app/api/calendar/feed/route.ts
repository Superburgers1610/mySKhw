import { NextResponse, type NextRequest } from 'next/server';
import { buildIcs } from '@/domain/ics';
import { APP_NAME, APP_URL } from '@/lib/brand';
import { now } from '@/lib/clock';
import { createAdminClient } from '@/server/supabase/admin';
import { tooMany } from '@/server/rateLimit';
import { loadUserFeed } from '@/server/userFeed';

/**
 * The calendar subscription: the token owner's unfinished upcoming items as .ics, with their
 * personal due dates and include options. Calendar apps poll every 5 to 60 minutes; the limit
 * of 60 fetches an hour per link is plenty.
 */
export async function GET(request: NextRequest) {
  const token = request.nextUrl.searchParams.get('token');
  if (!token) return new NextResponse(null, { status: 404 });
  const db = createAdminClient();
  const { data: owner } = await db
    .from('calendar_tokens')
    .select()
    .eq('token', token)
    .maybeSingle();
  if (!owner) return new NextResponse(null, { status: 404 });
  const userId = owner.user_id;
  const limited = await tooMany(db, `feed:${userId}`, 60, 60);
  if (limited) return limited;
  // Shown in Settings as proof the calendar app is checking in.
  const seen = db
    .from('calendar_tokens')
    .update({ last_fetched_at: now().toISOString() })
    .eq('user_id', userId);

  const { items, announcements } = await loadUserFeed(db, userId);

  const ics = buildIcs(
    items,
    announcements,
    {
      includePersonal: owner.include_personal,
      includeAnnouncements: owner.include_announcements,
      includeEvents: owner.include_events,
    },
    { now: now(), appUrl: APP_URL ?? request.nextUrl.origin, calendarName: APP_NAME },
  );
  await seen;
  return new NextResponse(ics, {
    headers: {
      'Content-Type': 'text/calendar; charset=utf-8',
      'Cache-Control': 'private, max-age=900',
    },
  });
}
