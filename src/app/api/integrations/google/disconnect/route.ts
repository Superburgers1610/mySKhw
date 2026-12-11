import { NextResponse, type NextRequest } from 'next/server';
import { disconnectUser } from '@/server/calendarSync';
import { createAdminClient } from '@/server/supabase/admin';
import { tooMany } from '@/server/rateLimit';
import { crossSite } from '@/server/origin';
import { createClient } from '@/server/supabase/server';

/** Disconnect Google Calendar. Body: { deleteCalendar: boolean }. */
export async function POST(request: NextRequest) {
  const blocked = crossSite(request);
  if (blocked) return blocked;
  const { data } = await (await createClient()).auth.getUser();
  if (!data.user) return new NextResponse(null, { status: 401 });
  const db = createAdminClient();
  const limited = await tooMany(db, `gdisconnect:${data.user.id}`, 20, 60);
  if (limited) return limited;
  const body = (await request.json().catch(() => ({}))) as { deleteCalendar?: boolean };
  await disconnectUser(db, data.user.id, !!body.deleteCalendar);
  return new NextResponse(null, { status: 204 });
}
