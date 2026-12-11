import 'server-only';
import { timingSafeEqual } from 'node:crypto';
import { now } from '@/lib/clock';
import type { createAdminClient } from './supabase/admin';

/**
 * pg_cron's call (Authorization: Bearer CRON_SECRET). Refuses everything when the secret is missing
 * or short, so a deployment without it can't be triggered with "Bearer undefined".
 */
export function isCron(request: Request): boolean {
  const secret = process.env.CRON_SECRET ?? '';
  if (secret.length < 16) return false;
  const got = Buffer.from(request.headers.get('authorization') ?? '');
  const want = Buffer.from(`Bearer ${secret}`);
  return got.length === want.length && timingSafeEqual(got, want);
}

/** Records that a cron job ran (read by /api/health). */
export const beat = (db: ReturnType<typeof createAdminClient>, name: string) =>
  db.from('cron_heartbeats').upsert({ name, ran_at: now().toISOString() });
