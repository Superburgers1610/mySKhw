import 'server-only';
import webpush from 'web-push';
import { APP_URL } from '@/lib/brand';
import type { Database } from '@/types/database';
import type { createAdminClient } from './supabase/admin';

type Device = Database['public']['Tables']['push_subscriptions']['Row'];
export interface Push {
  /** Also the notification's tag, so a repeat replaces the earlier one. */
  key: string;
  title: string;
  body: string;
  url: string;
}

/** Pushes in flight at once; a serverless function has about 1,024 sockets. */
const SENDING = 50;

/**
 * Allowed push services (Chrome and Android, Firefox, Safari, Edge). A saved endpoint is user input,
 * so any other host is never sent to: the server would POST wherever a user pointed it.
 * Fixed list: add a host when a browser with another push service needs one.
 */
const PUSH_HOSTS =
  /^(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|web\.push\.apple\.com|[a-z0-9-]+\.notify\.windows\.com)$/;
export function isPushService(endpoint: string): boolean {
  try {
    const url = new URL(endpoint);
    return url.protocol === 'https:' && PUSH_HOSTS.test(url.hostname);
  } catch {
    return false;
  }
}

/**
 * Web Push to each device, 50 at a time. Devices the browser dropped (404, 410) are
 * forgotten. Returns how many arrived at the push service.
 */
export async function sendPushes(
  db: ReturnType<typeof createAdminClient>,
  sends: { push: Push; device: Device }[],
) {
  webpush.setVapidDetails(
    APP_URL || 'mailto:admin@localhost',
    process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY!,
    process.env.VAPID_PRIVATE_KEY!,
  );
  const gone: string[] = [];
  let sent = 0;
  let next = 0;
  const worker = async () => {
    while (next < sends.length) {
      const { push: p, device: d } = sends[next++]!;
      if (!isPushService(d.endpoint)) continue;
      await webpush
        .sendNotification(
          { endpoint: d.endpoint, keys: { p256dh: d.p256dh, auth: d.auth } },
          JSON.stringify({ title: p.title, body: p.body, url: p.url, tag: p.key }),
          { timeout: 10_000 },
        )
        .then(
          () => sent++,
          (e: { statusCode?: number }) => {
            if (e.statusCode === 404 || e.statusCode === 410) gone.push(d.id);
          },
        );
    }
  };
  await Promise.all(Array.from({ length: SENDING }, worker));
  // A few hundred ids per request keeps the URL short.
  for (let i = 0; i < gone.length; i += 200)
    await db
      .from('push_subscriptions')
      .delete()
      .in('id', gone.slice(i, i + 200));
  return { sent, gone: gone.length };
}
