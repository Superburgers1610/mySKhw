import { createTranslator } from 'next-intl';
import { NextResponse, type NextRequest } from 'next/server';
import { splitOffset } from '@/domain/format';
import { afterQuiet, dailyDue, remindersDue, type Rule } from '@/domain/reminders';
import { planHref } from '@/domain/planner';
import { all, PAGE } from '@/lib/all';
import { APP_NAME } from '@/lib/brand';
import { now } from '@/lib/clock';
import { beat, isCron } from '@/server/cron';
import { sendPushes, type Push } from '@/server/push';
import { createAdminClient } from '@/server/supabase/admin';
import en from '../../../../../messages/en.json';
import th from '../../../../../messages/th.json';

// One time zone (Asia/Bangkok, UTC+7, no daylight saving); read profiles.timezone if the app ever
// spans zones.
const TZ = 7 * 60;
/** Each run covers the last 5 minutes, so a missed run is caught up; the log stops duplicates. */
const WINDOW_MS = 5 * 60_000;
/**
 * More new items than this in one window is a bulk insert (a script, an import), not people
 * posting: no class-update pushes for it.
 */
const BULK = 100;
const translators = {
  en: createTranslator({ locale: 'en', messages: en }),
  th: createTranslator({ locale: 'th', messages: th }),
};

const group = <T extends { user_id: string }>(rows: T[]) => {
  const out = new Map<string, T[]>();
  for (const r of rows) {
    const list = out.get(r.user_id);
    if (list) list.push(r);
    else out.set(r.user_id, [r]);
  }
  return out;
};

/**
 * Pushes, run every minute by pg_cron with the cron secret: due reminders, the daily summary, planned
 * block starts, and new class items (students hold no live connection on the Free plan). Each goes
 * once per device, in the user's language.
 */
export async function POST(request: NextRequest) {
  if (!isCron(request)) return new NextResponse(null, { status: 401 });
  const db = createAdminClient();

  const to = now();
  const from = new Date(to.getTime() - WINDOW_MS);
  // Reads every enabled user's settings, rules and devices each run (3 pages a minute at 3,000
  // users); candidates are narrowed in SQL.
  let settings, rules, subs, candidates, starts, posted;
  try {
    [settings, rules, subs, candidates, starts, posted] = await Promise.all([
      all((a, b) =>
        db
          .from('notification_settings')
          .select('*, profiles(locale)')
          .eq('enabled', true)
          .order('user_id')
          .range(a, b),
      ),
      all((a, b) =>
        db
          .from('notification_rules')
          .select()
          .order('user_id')
          .order('item_type')
          .order('offset_min')
          .range(a, b),
      ),
      all((a, b) => db.from('push_subscriptions').select().order('id').range(a, b)),
      all((a, b) =>
        db
          .rpc('reminder_candidates', { p_from: from.toISOString(), p_to: to.toISOString() })
          .order('user_id')
          .order('assignment_id')
          .range(a, b),
      ),
      all((a, b) =>
        db
          .rpc('plan_start_candidates', { p_from: from.toISOString(), p_to: to.toISOString() })
          .order('block_id')
          .range(a, b),
      ),
      all((a, b) =>
        db
          .from('assignments')
          .select('id, class_id, title, created_by, subjects(name), classes(name)')
          .gte('created_at', from.toISOString())
          .lt('created_at', to.toISOString())
          .is('deleted_at', null)
          .order('id')
          .range(a, b),
      ),
    ]);
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
  await beat(db, 'reminders');
  const itemsOf = group(candidates);
  // Personal tasks have no item link: their reminders open the hub.
  const personal = new Set(candidates.filter((c) => c.personal).map((c) => c.assignment_id));
  const startsOf = group(starts);
  const rulesOf = group(rules);
  const devicesOf = group(subs);
  const tOf = (s: (typeof settings)[number]) =>
    translators[s.profiles?.locale === 'th' ? 'th' : 'en'];
  const quietOf = (s: (typeof settings)[number]) =>
    s.quiet_from && s.quiet_to ? { from: s.quiet_from, to: s.quiet_to } : null;

  type Entry = Push & { userId: string; news?: (count: number) => string };
  const pushes: Entry[] = [];
  const add = (s: (typeof settings)[number], p: Omit<Entry, 'title' | 'userId'>) =>
    pushes.push({
      ...p,
      userId: s.user_id,
      title: tOf(s)('settings.notify.testTitle', { appName: APP_NAME }),
    });

  for (const s of settings) {
    const t = tOf(s);
    const items = (itemsOf.get(s.user_id) ?? []).map((c) => ({
      id: c.assignment_id,
      title: c.title,
      type: c.type,
      dueOn: c.due_on,
      dueTime: c.due_time,
    }));
    const myRules: Rule[] = (rulesOf.get(s.user_id) ?? []).map((r) => ({
      type: r.item_type,
      offsetMin: r.offset_min,
    }));
    for (const { item, offsetMin } of remindersDue(items, myRules, quietOf(s), from, to, TZ)) {
      const { unit, n } = splitOffset(offsetMin);
      add(s, {
        key: `rem:${s.user_id}:${item.id}:${offsetMin}:${item.dueOn}`,
        body: t('push.dueIn', {
          title: item.title,
          time: t(`settings.notify.units.${unit}`, { count: n }),
        }),
        url: personal.has(item.id) ? '/dashboard' : `/dashboard?item=${item.id}`,
      });
    }
    // A block that starts in quiet hours stays quiet: by the time they end it's under way.
    if (afterQuiet(to, quietOf(s), TZ).getTime() === to.getTime())
      for (const b of startsOf.get(s.user_id) ?? [])
        add(s, {
          key: `plan:${s.user_id}:${b.block_id}:${b.day}:${b.start_min}`,
          body: t('push.planStart', { title: b.title }),
          url: planHref(b.day),
        });
    const day = s.daily_summary_at && dailyDue(s.daily_summary_at, from, to, TZ);
    const today = day ? items.filter((i) => i.dueOn === day).length : 0;
    if (day && today)
      add(s, {
        key: `day:${s.user_id}:${day}`,
        body: t('push.daily', { count: today }),
        url: '/dashboard',
      });
  }

  // New class items: everyone in the class but the poster and teachers, unless they muted the
  // class or it's their quiet hours (then the hub shows it next time; no ping in the morning).
  if (posted.length && posted.length <= BULK) {
    const settingsOf = new Map(settings.map((s) => [s.user_id, s]));
    let members;
    try {
      members = await all((a, b) =>
        db
          .from('memberships')
          .select('class_id, user_id')
          .in('class_id', [...new Set(posted.map((p) => p.class_id))])
          .neq('role', 'TEACHER')
          .order('id')
          .range(a, b),
      );
    } catch (e) {
      return NextResponse.json({ error: (e as Error).message }, { status: 500 });
    }
    for (const item of posted)
      for (const m of members) {
        const s = settingsOf.get(m.user_id);
        if (m.class_id !== item.class_id || m.user_id === item.created_by || !s) continue;
        if (s.muted_classes.includes(item.class_id)) continue;
        if (afterQuiet(to, quietOf(s), TZ).getTime() !== to.getTime()) continue;
        const t = tOf(s);
        add(s, {
          key: `new:${s.user_id}:${item.id}`,
          body: item.subjects
            ? t('push.newItem', { subject: item.subjects.name, title: item.title })
            : t('push.newInClass', { name: item.classes?.name ?? '', title: item.title }),
          url: `/dashboard?item=${item.id}`,
          news: (count) => t('push.newMany', { count }),
        });
      }
  }
  if (!pushes.length) return NextResponse.json({ sent: 0 });

  // Exactly once: only keys this run inserted are sent. Writes go in pages, like reads.
  const fresh = new Set<string>();
  for (let i = 0; i < pushes.length; i += PAGE) {
    const logged = await db
      .from('notification_log')
      .upsert(
        pushes.slice(i, i + PAGE).map((p) => ({ dedupe_key: p.key, user_id: p.userId })),
        { onConflict: 'dedupe_key', ignoreDuplicates: true },
      )
      .select('dedupe_key');
    if (logged.error) return NextResponse.json({ error: logged.error.message }, { status: 500 });
    for (const r of logged.data) fresh.add(r.dedupe_key);
  }

  // Several new items for one person in one run (a rep posting a batch) become one push.
  const out: Entry[] = [];
  const news = new Map<string, Entry[]>();
  for (const p of pushes.filter((p) => fresh.has(p.key)))
    if (p.news) news.set(p.userId, [...(news.get(p.userId) ?? []), p]);
    else out.push(p);
  for (const [userId, [first, ...more]] of news)
    out.push(
      more.length
        ? {
            ...first!,
            key: `new:${userId}:${to.getTime()}`,
            body: first!.news!(more.length + 1),
            url: '/dashboard',
          }
        : first!,
    );

  return NextResponse.json(
    await sendPushes(
      db,
      out.flatMap((push) => (devicesOf.get(push.userId) ?? []).map((device) => ({ push, device }))),
    ),
  );
}
