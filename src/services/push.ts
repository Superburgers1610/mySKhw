import type { ItemType } from '@/domain/types';
import { createClient, USE_SUPABASE } from './supabase';

type ReminderType = Exclude<ItemType, 'ANNOUNCEMENT'>;
export interface Prefs {
  enabled: boolean;
  perType: Record<ReminderType, { on: boolean; offsetsMin: number[] }>;
  dailySummary: { on: boolean; at: string };
  /** false = muted ("Updates from <class>" off). */
  classUpdates: Record<string, boolean>;
  quiet?: { from: string; to: string };
  /** Missing = on. */
  planStarts?: boolean;
}

/** The server's reminder offsets are 5 minutes to 14 days. */
const inRange = (m: number) => m >= 5 && m <= 20160;
const hhmm = (time: string) => time.slice(0, 5);

const device = async () =>
  (await navigator.serviceWorker?.getRegistration())?.pushManager.getSubscription() ?? null;

/**
 * This device's Web Push subscription, saved for the server's pushes. Needs the service worker
 * (production builds) and granted permission; otherwise it does nothing. The signed-in user takes
 * the device over from whoever used it before.
 */
export async function subscribePush() {
  const key = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  if (!USE_SUPABASE || !key || typeof Notification === 'undefined') return;
  if (Notification.permission !== 'granted') return;
  if (!(await navigator.serviceWorker?.getRegistration())) return;
  // Subscribing needs an active worker; right after installing to the Home Screen it may not be yet.
  const reg = await navigator.serviceWorker.ready;
  const sub =
    (await reg.pushManager.getSubscription()) ??
    (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key }));
  const { endpoint, keys } = sub.toJSON();
  if (!endpoint || !keys) return;
  await createClient().rpc('claim_push_subscription', {
    p_endpoint: endpoint,
    p_p256dh: keys.p256dh!,
    p_auth: keys.auth!,
    p_user_agent: navigator.userAgent,
  });
}

/** Signing out: this device stops getting this account's pushes. Best effort, never blocks. */
export async function unsubscribePush() {
  try {
    const sub = await device();
    if (!sub) return;
    await createClient().from('push_subscriptions').delete().eq('endpoint', sub.endpoint);
    await sub.unsubscribe();
  } catch {}
}

/** The reminder preferences the server acts on, in one transaction. */
export async function savePushPrefs(n: Prefs, locale: 'en' | 'th') {
  await createClient().rpc('save_notification_prefs', {
    p_enabled: n.enabled,
    // The generated types miss that these may be null.
    p_daily_at: (n.dailySummary.on ? n.dailySummary.at : null) as string,
    p_quiet_from: (n.quiet?.from ?? null) as string,
    p_quiet_to: (n.quiet?.to ?? null) as string,
    p_muted: Object.keys(n.classUpdates).filter((id) => n.classUpdates[id] === false),
    p_locale: locale,
    p_plan_starts: n.planStarts ?? true,
    p_rules: Object.entries(n.perType).flatMap(([type, r]) =>
      r.on ? r.offsetsMin.filter(inRange).map((offset) => ({ type, offset })) : [],
    ),
  });
}

/**
 * The preferences saved on the server, so a new phone shows what's really on. Null when they were
 * never saved (this device's stay). A type switched off keeps this device's times.
 */
export async function loadPushPrefs(current: Prefs): Promise<Prefs | null> {
  const db = createClient();
  const [s, rules] = await Promise.all([
    db.from('notification_settings').select().maybeSingle(),
    db.from('notification_rules').select(),
  ]);
  if (!s.data) return null;
  const offsets: Partial<Record<ReminderType, number[]>> = {};
  for (const r of rules.data ?? [])
    (offsets[r.item_type as ReminderType] ??= []).push(r.offset_min);
  const perType = { ...current.perType };
  for (const type of Object.keys(perType) as ReminderType[]) {
    const mine = offsets[type]?.sort((a, b) => b - a);
    perType[type] = mine ? { on: true, offsetsMin: mine } : { ...perType[type], on: false };
  }
  const { enabled, daily_summary_at, quiet_from, quiet_to, muted_classes, plan_starts } = s.data;
  return {
    enabled,
    planStarts: plan_starts,
    perType,
    dailySummary: daily_summary_at
      ? { on: true, at: hhmm(daily_summary_at) }
      : { ...current.dailySummary, on: false },
    classUpdates: Object.fromEntries(muted_classes.map((id) => [id, false])),
    ...(quiet_from && quiet_to ? { quiet: { from: hhmm(quiet_from), to: hhmm(quiet_to) } } : {}),
  };
}

/** A real push from the server to each of the user's devices; how many it reached. */
export async function sendTestPush(): Promise<number> {
  const res = await fetch('/api/push/test', { method: 'POST' });
  if (!res.ok) throw new Error(String(res.status));
  return ((await res.json()) as { sent: number }).sent;
}
