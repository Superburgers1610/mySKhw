import 'server-only';
import { NextResponse } from 'next/server';

/**
 * 403 for a POST not from our own pages, else null. These routes trust the session cookie alone
 * (SameSite=Lax is the only other lock): Sec-Fetch-Site decides, else Origin against Host. With
 * neither header it isn't a browser, so no ambient cookie came along.
 */
export function crossSite(request: Request) {
  const site = request.headers.get('sec-fetch-site');
  const origin = request.headers.get('origin');
  const foreign = site
    ? site !== 'same-origin' && site !== 'none'
    : origin !== null && URL.parse(origin)?.host !== request.headers.get('host');
  return foreign ? new NextResponse(null, { status: 403 }) : null;
}
