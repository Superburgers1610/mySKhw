import 'server-only';
import { createHash } from 'node:crypto';
import { createTranslator } from 'next-intl';
import { desiredEvents, type GcalEvent } from '@/domain/gcal';
import type { ItemType } from '@/domain/types';
import { all } from '@/lib/all';
import { APP_NAME, APP_URL } from '@/lib/brand';
import { now } from '@/lib/clock';
import en from '../../messages/en.json';
import th from '../../messages/th.json';
import { api, decrypt, fromBytea, GoogleError, refreshAccess, revoke } from './google';
import type { createAdminClient } from './supabase/admin';
import { loadUserFeed, SCHOOL_TZ } from './userFeed';

type Db = ReturnType<typeof createAdminClient>;

/** Items due more than two weeks ago aren't copied on a first sync. */
const PAST_DAYS = 14;
/** Google writes per user per run; the rest waits for the next run (Vercel's time limit). */
const MAX_WRITES = 150;

const must = <T>(r: { data: T; error: { message: string } | null }) => {
  if (r.error) throw new Error(r.error.message);
  return r.data;
};
const hash = (e: GcalEvent) => createHash('sha256').update(JSON.stringify(e)).digest('hex');

async function accessFor(db: Db, userId: string) {
  const t = must(await db.from('google_calendar_tokens').select().eq('user_id', userId).single())!;
  const refresh = decrypt(fromBytea(t.refresh_token_ciphertext), fromBytea(t.refresh_token_iv));
  return { refresh, access: await refreshAccess(refresh) };
}

/** The app's own calendar in the user's Google account (calendar.app.created scope). */
export async function createCalendar(access: string) {
  const cal = await api<{ id: string }>(access, 'POST', '/calendars', {
    summary: APP_NAME,
    timeZone: SCHOOL_TZ,
  });
  return cal!.id;
}

/**
 * One user's sync: their calendar should hold the desired events, compared by hash with what was
 * last pushed, so Google only hears about real changes. Returns 'more' when the write budget ran out.
 * Each job re-diffs the whole set (one DB load, no Google reads); per-item jobs if that load grows.
 */
export async function syncUser(db: Db, userId: string): Promise<'done' | 'more' | 'skipped'> {
  const conn = must(
    await db.from('google_calendar_connections').select().eq('user_id', userId).maybeSingle(),
  );
  if (!conn || conn.status === 'needs_reauth' || conn.status === 'disconnecting') return 'skipped';
  const fail = (status: 'needs_reauth' | 'error', error: string) =>
    db
      .from('google_calendar_connections')
      .update({ status, last_error: error })
      .eq('user_id', userId);

  let access: string;
  try {
    access = (await accessFor(db, userId)).access;
  } catch (e) {
    // Revoked in Google, or the 7-day expiry of an app in Google's Testing mode.
    if (e instanceof GoogleError && e.reason === 'invalid_grant') {
      await fail('needs_reauth', e.reason);
      return 'skipped';
    }
    throw e;
  }

  try {
    const [profile, rules, links, feed] = await Promise.all([
      db.from('profiles').select('locale').eq('id', userId).single(),
      db.from('notification_rules').select().eq('user_id', userId),
      all((a, b) =>
        db
          .from('google_event_links')
          .select()
          .eq('user_id', userId)
          .order('source_type')
          .order('source_id')
          .range(a, b),
      ),
      loadUserFeed(db, userId),
    ]);
    const locale = profile.data?.locale === 'th' ? 'th' : 'en';
    const t = createTranslator({ locale, messages: locale === 'th' ? th : en });
    const reminders: Partial<Record<ItemType, number[]>> = {};
    for (const r of must(rules) ?? []) (reminders[r.item_type] ??= []).push(r.offset_min);
    const { events, old } = desiredEvents(
      feed.items,
      feed.announcements,
      {
        includePersonal: conn.include_personal,
        includeEvents: conn.include_events,
        includeAnnouncements: conn.include_announcements,
        keepCompleted: conn.keep_completed,
        useGoogleReminders: conn.use_google_reminders,
        includePlans: conn.include_plans,
      },
      {
        from: new Date(now().getTime() - PAST_DAYS * 86_400_000),
        appUrl: APP_URL ?? '',
        timeZone: SCHOOL_TZ,
        managedNote: t('settings.calendar.managed', { appName: APP_NAME }),
        reminders,
      },
      { blocks: feed.blocks, name: (title) => t('settings.calendar.planned', { title }) },
    );

    let calendar = conn.calendar_id ?? '';
    const pushed = new Map(links.map((l) => [l.source_id, l]));
    if (!calendar) {
      calendar = await createCalendar(access);
      await db
        .from('google_calendar_connections')
        .update({ calendar_id: calendar })
        .eq('user_id', userId);
      pushed.clear();
      await db.from('google_event_links').delete().eq('user_id', userId);
    }
    const path = (id = '') => `/calendars/${encodeURIComponent(calendar)}/events${id && `/${id}`}`;

    let writes = 0;
    for (const [id, e] of events) {
      const h = hash(e);
      const link = pushed.get(id);
      if (link?.content_hash === h) continue;
      if (writes++ >= MAX_WRITES) return 'more';
      try {
        await api(access, link ? 'PUT' : 'POST', link ? path(e.id) : path(), e);
      } catch (err) {
        if (!(err instanceof GoogleError)) throw err;
        if (err.status === 409)
          await api(access, 'PUT', path(e.id), e); // Already exists: update it.
        else if (err.status === 404 && link)
          await api(access, 'POST', path(), e); // removed in Google
        else if (err.status === 404) {
          // The user deleted the calendar: make a new one next run and push everything again.
          await db
            .from('google_calendar_connections')
            .update({ calendar_id: null })
            .eq('user_id', userId);
          return 'more';
        } else throw err;
      }
      must(
        await db.from('google_event_links').upsert({
          user_id: userId,
          source_type: e.extendedProperties.private.mskType,
          source_id: id,
          google_event_id: e.id,
          content_hash: h,
          pushed_at: now().toISOString(),
        }),
      );
    }
    // Gone, completed or excluded: remove. Old items are left as they are.
    for (const [id, link] of pushed) {
      if (events.has(id) || old.has(id)) continue;
      if (writes++ >= MAX_WRITES) return 'more';
      await api(access, 'DELETE', path(link.google_event_id)).catch((err) => {
        if (!(err instanceof GoogleError) || (err.status !== 404 && err.status !== 410)) throw err;
      });
      await db.from('google_event_links').delete().eq('user_id', userId).eq('source_id', id);
    }

    await db
      .from('google_calendar_connections')
      .update({ status: 'active', last_error: null, last_synced_at: now().toISOString() })
      .eq('user_id', userId);
    return 'done';
  } catch (e) {
    if (e instanceof GoogleError && e.status === 401) {
      await fail('needs_reauth', e.reason);
      return 'skipped';
    }
    await fail('error', e instanceof Error ? e.message : 'sync failed');
    throw e;
  }
}

/** Queue a whole-set sync for the user (the DB triggers queue the everyday changes). */
export const enqueueFull = (db: Db, userId: string, delayMs = 0) =>
  db.from('calendar_sync_queue').upsert({
    user_id: userId,
    source_type: 'full',
    source_id: userId,
    next_attempt_at: new Date(now().getTime() + delayMs).toISOString(),
  });

/**
 * Disconnect: optionally delete the mySKhw calendar, revoke Google's grant, and forget the
 * connection, token, links and queued jobs. Account deletion runs this first.
 */
export async function disconnectUser(db: Db, userId: string, deleteCalendar: boolean) {
  const conn = must(
    await db.from('google_calendar_connections').select().eq('user_id', userId).maybeSingle(),
  );
  if (!conn) return;
  try {
    const { refresh, access } = await accessFor(db, userId);
    if (deleteCalendar && conn.calendar_id)
      await api(access, 'DELETE', `/calendars/${encodeURIComponent(conn.calendar_id)}`).catch(
        () => {},
      );
    await revoke(refresh);
  } catch {
    // Already revoked in Google: nothing to clean up there.
  }
  await db.from('google_event_links').delete().eq('user_id', userId);
  await db.from('calendar_sync_queue').delete().eq('user_id', userId);
  must(await db.from('google_calendar_connections').delete().eq('user_id', userId));
}
