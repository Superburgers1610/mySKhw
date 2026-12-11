import { NextResponse, type NextRequest } from 'next/server';
import { createCalendar, enqueueFull } from '@/server/calendarSync';
import { CALENDAR_SCOPE, encrypt, exchangeCode, idClaims, toBytea } from '@/server/google';
import { now } from '@/lib/clock';
import { createAdminClient } from '@/server/supabase/admin';
import { createClient } from '@/server/supabase/server';

/**
 * Google's redirect target. Checks the state, trades the code, requires the calendar box to be
 * ticked, stores the refresh token encrypted, creates the mySKhw calendar and queues a full sync.
 * Settings then shows ?google=connected, denied or failed.
 */
export async function GET(request: NextRequest) {
  const url = request.nextUrl;
  const back = (result: string) => {
    const res = NextResponse.redirect(new URL(`/settings/calendar?google=${result}`, url.origin));
    res.cookies.delete({ name: 'myskhw-gcal', path: '/api/integrations/google' });
    return res;
  };
  const [state, verifier] = (request.cookies.get('myskhw-gcal')?.value ?? '').split('.');
  const code = url.searchParams.get('code');
  if (!code || !state || !verifier || state !== url.searchParams.get('state')) {
    console.error('google calendar connect: state check failed', { code: !!code, cookie: !!state });
    return back(url.searchParams.get('error') === 'access_denied' ? 'denied' : 'failed');
  }
  const { data } = await (await createClient()).auth.getUser();
  if (!data.user) return back('failed');

  try {
    const tokens = await exchangeCode(url.origin, code, verifier);
    // Google shows the calendar permission as its own checkbox; unticked means no sync.
    if (!tokens.scope.split(' ').includes(CALENDAR_SCOPE) || !tokens.refresh_token)
      return back('denied');
    const google = idClaims(tokens.id_token!);
    const db = createAdminClient();
    const userId = data.user.id;
    const old = await db
      .from('google_calendar_connections')
      .select('calendar_id')
      .eq('user_id', userId)
      .maybeSingle();
    // Reconnecting keeps the calendar it already made.
    const calendarId = old.data?.calendar_id ?? (await createCalendar(tokens.access_token));
    const { error } = await db.from('google_calendar_connections').upsert({
      user_id: userId,
      google_sub: google.sub,
      google_email: google.email,
      calendar_id: calendarId,
      status: 'active',
      last_error: null,
    });
    if (error) throw new Error(error.message);
    const secret = encrypt(tokens.refresh_token);
    const saved = await db.from('google_calendar_tokens').upsert({
      user_id: userId,
      refresh_token_ciphertext: toBytea(secret.ciphertext),
      refresh_token_iv: toBytea(secret.iv),
      key_id: secret.keyId,
      granted_scopes: tokens.scope.split(' '),
      updated_at: now().toISOString(),
    });
    if (saved.error) throw new Error(saved.error.message);
    await enqueueFull(db, userId);
    return back('connected');
  } catch (e) {
    // The reason (e.g. "google 403 accessNotConfigured") goes to the server log, never the page.
    console.error('google calendar connect failed:', e instanceof Error ? e.message : e);
    return back('failed');
  }
}
