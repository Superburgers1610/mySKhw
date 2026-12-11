import { NextResponse } from 'next/server';
import { disconnectUser } from '@/server/calendarSync';
import { createAdminClient } from '@/server/supabase/admin';
import { tooMany } from '@/server/rateLimit';
import { crossSite } from '@/server/origin';
import { createClient } from '@/server/supabase/server';

/**
 * Delete account. The database cascades the user's profile, memberships, check-offs, personal
 * data and devices. Owners of active classes must archive or hand them over first (409).
 */
export async function POST(request: Request) {
  const blocked = crossSite(request);
  if (blocked) return blocked;
  const { data } = await (await createClient()).auth.getUser();
  if (!data.user) return new NextResponse(null, { status: 401 });
  const db = createAdminClient();
  const limited = await tooMany(db, `delete:${data.user.id}`, 5, 60);
  if (limited) return limited;
  const { count } = await db
    .from('classes')
    .select('id', { count: 'exact', head: true })
    .eq('created_by', data.user.id)
    .eq('archived', false);
  if (count) return new NextResponse(null, { status: 409 });
  await disconnectUser(db, data.user.id, false); // Revoke Google's grant first.
  const { error } = await db.auth.admin.deleteUser(data.user.id);
  if (error) {
    // The reason goes to the server log, never the page.
    console.error('delete account failed:', error.message);
    return new NextResponse(null, { status: 500 });
  }
  return new NextResponse(null, { status: 204 });
}
