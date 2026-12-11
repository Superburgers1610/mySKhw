import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

/** The deployment's build. An open app compares it with its own and offers a refresh. */
export function GET() {
  return NextResponse.json(
    { build: process.env.NEXT_PUBLIC_BUILD_ID ?? '' },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}
