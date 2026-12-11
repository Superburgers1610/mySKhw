import { createTranslator } from 'next-intl';
import { NextResponse } from 'next/server';
import { APP_NAME } from '@/lib/brand';
import { sendPushes } from '@/server/push';
import { tooMany } from '@/server/rateLimit';
import { createAdminClient } from '@/server/supabase/admin';
import { crossSite } from '@/server/origin';
import { createClient } from '@/server/supabase/server';
import en from '../../../../../messages/en.json';
import th from '../../../../../messages/th.json';

/** "Send a test": a real push from the server to every device of the signed-in user. */
export async function POST(request: Request) {
  const blocked = crossSite(request);
  if (blocked) return blocked;
  const { data } = await (await createClient()).auth.getUser();
  if (!data.user) return new NextResponse(null, { status: 401 });
  const db = createAdminClient();
  const limited = await tooMany(db, `ptest:${data.user.id}`, 5, 60);
  if (limited) return limited;
  const [devices, profile] = await Promise.all([
    db.from('push_subscriptions').select().eq('user_id', data.user.id),
    db.from('profiles').select('locale').eq('id', data.user.id).single(),
  ]);
  const locale = profile.data?.locale === 'th' ? 'th' : 'en';
  const t = createTranslator({ locale, messages: locale === 'th' ? th : en });
  const push = {
    key: 'test',
    title: t('settings.notify.testTitle', { appName: APP_NAME }),
    body: t('push.test'),
    url: '/settings/notifications',
  };
  return NextResponse.json(
    await sendPushes(
      db,
      (devices.data ?? []).map((device) => ({ push, device })),
    ),
  );
}
