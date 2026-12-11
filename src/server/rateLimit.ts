import 'server-only';
import { NextResponse } from 'next/server';
import type { createAdminClient } from './supabase/admin';

/**
 * A 429 when `key` was used `max` times in the last `windowMin` minutes, else null.
 * Fails open: a database hiccup never locks people out.
 */
export async function tooMany(
  db: ReturnType<typeof createAdminClient>,
  key: string,
  max: number,
  windowMin: number,
) {
  const { data, error } = await db.rpc('rate_ok', {
    p_key: key,
    p_max: max,
    p_window_min: windowMin,
  });
  return !error && data === false ? new NextResponse(null, { status: 429 }) : null;
}
