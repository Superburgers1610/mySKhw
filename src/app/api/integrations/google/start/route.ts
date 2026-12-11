import { createHash, randomBytes } from 'node:crypto';
import { NextResponse, type NextRequest } from 'next/server';
import { consentUrl } from '@/server/google';
import { tooMany } from '@/server/rateLimit';
import { createAdminClient } from '@/server/supabase/admin';
import { createClient } from '@/server/supabase/server';

/**
 * Connect Google Calendar: its own consent, separate from sign-in. The state and the PKCE verifier
 * ride in a short-lived httpOnly cookie that the callback checks.
 */
export async function GET(request: NextRequest) {
  const origin = request.nextUrl.origin;
  const { data } = await (await createClient()).auth.getUser();
  if (!data.user) return NextResponse.redirect(new URL('/login', origin));
  const limited = await tooMany(createAdminClient(), `gstart:${data.user.id}`, 20, 60);
  if (limited) return limited;
  const state = randomBytes(16).toString('base64url');
  const verifier = randomBytes(32).toString('base64url');
  const challenge = createHash('sha256').update(verifier).digest('base64url');
  const res = NextResponse.redirect(consentUrl(origin, state, challenge, data.user.email));
  res.cookies.set('myskhw-gcal', `${state}.${verifier}`, {
    httpOnly: true,
    secure: origin.startsWith('https'),
    sameSite: 'lax',
    maxAge: 600,
    path: '/api/integrations/google',
  });
  return res;
}
