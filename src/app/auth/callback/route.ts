import { NextResponse, type NextRequest } from 'next/server';
import { safeNext } from '@/domain/auth';
import { createClient } from '@/server/supabase/server';

/**
 * Google's redirect target: trades the code for a session cookie, then on to /login. Supabase
 * reports the school-domain refusal as server_error (shown as the wrong-account state); a cancelled
 * picker goes back to sign-in; anything else is "Couldn't sign you in".
 */
export async function GET(request: NextRequest) {
  const url = request.nextUrl;
  const login = new URL('/login', url.origin);
  const next = safeNext(url.searchParams.get('next'));
  if (next) login.searchParams.set('next', next);
  const code = url.searchParams.get('code');
  const error = url.searchParams.get('error');
  const failed = code
    ? !!(await (await createClient()).auth.exchangeCodeForSession(code)).error
    : error !== 'access_denied';
  if (failed) login.searchParams.set('error', error === 'server_error' ? 'wrongAccount' : 'failed');
  return NextResponse.redirect(login);
}
