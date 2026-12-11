'use client';

import { useTranslations } from 'next-intl';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { buildIcs, syncPreview } from '@/domain/ics';
import { useFeedItems } from '@/hooks/useFeed';
import { useFormat } from '@/hooks/useFormat';
import { useNow } from '@/hooks/useNow';
import { GoogleG } from '@/components/auth/GoogleButton';
import { AlertIcon } from '@/components/icons';
import { ConfirmDialog } from '@/components/item/ConfirmDialog';
import { Button } from '@/components/ui/Button';
import { cx } from '@/components/ui/cx';
import { Segmented } from '@/components/ui/Segmented';
import { Sheet } from '@/components/ui/Sheet';
import { Switch } from '@/components/ui/Switch';
import { APP_NAME, appUrl } from '@/lib/brand';
import { copyText } from '@/lib/share';
import { CopiedLabel } from '@/components/ui/CopiedLabel';
import { calendarLastFetched } from '@/services/data';
import { USE_SUPABASE } from '@/services/supabase';
import { serverActions, useAppStore } from '@/store';
import { selectMyClasses } from '@/store/selectors';
import { useToasts } from '@/store/toasts';
import { SettingsCard, SwitchRow } from './Sections';

/** Calendar sync: Google live sync, then the subscribe link. */
export function CalendarSettings() {
  return (
    <>
      <GoogleCard />
      <SubscribeCard />
    </>
  );
}

function GoogleCard() {
  const t = useTranslations('settings.calendar');
  const gc = useAppStore((s) => s.settings.googleCalendar);
  const connect = useAppStore((s) => s.connectGoogle);
  const resync = useAppStore((s) => s.resyncGoogle);
  const disconnect = useAppStore((s) => s.disconnectGoogle);
  const setOptions = useAppStore((s) => s.setGoogleOptions);
  const email = useAppStore((s) => s.users[s.session.userId ?? '']?.email ?? '');
  const items = useFeedItems();
  const now = useNow(30_000);
  const { relative } = useFormat();
  const [consent, setConsent] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [alsoDelete, setAlsoDelete] = useState(true);
  const log = useMemo(() => syncPreview(items, gc.options, undefined), [items, gc.options]);
  const params = useSearchParams();
  const router = useRouter();
  const toast = useToasts((s) => s.push);
  // Back from Google: say how it went, and run the first sync right away.
  const result = params.get('google');
  useEffect(() => {
    if (!result) return;
    router.replace('/settings/calendar');
    if (result === 'connected') {
      toast({ message: t('connectedToast'), success: true });
      void resync();
    } else toast({ message: t(result === 'denied' ? 'deniedToast' : 'failedToast') });
  }, [result, router, toast, resync, t]);
  const connected = gc.status !== 'disconnected' && gc.status !== 'connecting';
  const o = gc.options;

  const header = (
    <div className="flex items-center gap-3 px-4 pt-3.5 pb-3">
      <span
        aria-hidden
        className="flex size-10 items-center justify-center rounded-chip bg-surface-2"
      >
        <GoogleG size={22} />
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="text-body font-semibold">{t('google')}</span>
        <span className="text-small text-text-2">{t('googleSub')}</span>
      </span>
      {connected && gc.status !== 'needs_reauth' && gc.status !== 'error' && (
        <span className="text-small font-semibold text-success">{t('on')}</span>
      )}
    </div>
  );

  if (!connected)
    return (
      <SettingsCard>
        {header}
        <p className="px-4 pb-3 text-small text-text-2">{t('explain', { appName: APP_NAME })}</p>
        <div className="px-4 pb-4">
          <Button
            size="lg"
            block
            // The real backend goes straight to Google's own consent screen.
            onClick={() => (USE_SUPABASE ? void connect() : setConsent(true))}
            disabled={gc.status === 'connecting'}
          >
            {gc.status === 'connecting' ? t('connecting') : t('connect')}
          </Button>
        </div>
        <ConsentSheet
          open={consent}
          email={email}
          onClose={() => setConsent(false)}
          onContinue={() => {
            setConsent(false);
            void connect();
          }}
        />
      </SettingsCard>
    );

  return (
    <SettingsCard
      className={cx(
        gc.status === 'needs_reauth' || gc.status === 'error'
          ? 'border-danger/40'
          : 'border-success/40 shadow-[0_0_0_3px_rgb(19_121_58/0.10),var(--shadow-card)]',
      )}
    >
      {header}
      {(gc.status === 'needs_reauth' || gc.status === 'error') && (
        <div
          role="alert"
          className="mx-4 mb-3 flex gap-2.5 rounded-row bg-danger-soft px-3.5 py-3 text-small text-ink"
        >
          <AlertIcon size={18} className="mt-0.5 shrink-0 text-danger" />
          <span className="flex flex-1 flex-col gap-2">
            {gc.status === 'needs_reauth' ? t('reauth') : t('syncError')}
            <Button
              variant="secondary"
              className="self-start bg-surface"
              onClick={() => void (gc.status === 'needs_reauth' ? connect() : resync())}
            >
              {gc.status === 'needs_reauth' ? t('reconnect') : t('retry')}
            </Button>
          </span>
        </div>
      )}
      <div className="flex items-center gap-3 border-t border-line px-4 py-3">
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="truncate text-small font-semibold">{gc.email}</span>
          <span className="text-small text-text-2" aria-live="polite">
            {gc.status === 'syncing'
              ? t('syncing')
              : gc.lastSyncedAt
                ? t('synced', { when: relative(gc.lastSyncedAt, now) })
                : null}
          </span>
        </span>
        <Button
          variant="secondary"
          onClick={() => void resync()}
          disabled={gc.status === 'syncing'}
        >
          {t('syncNow')}
        </Button>
      </div>
      {/* A preview of what a sync would do. The real sync has no such log. */}
      {!USE_SUPABASE && (
        <p className="border-t border-line px-4 py-2.5 text-small text-text-2">
          {t('log', { created: log.created, updated: log.updated, removed: log.removed })}
        </p>
      )}
      <SwitchRow
        label={t('personal')}
        checked={o.includePersonal}
        onChange={(v) => setOptions({ includePersonal: v })}
      />
      <SwitchRow
        label={t('events')}
        checked={o.includeEvents}
        onChange={(v) => setOptions({ includeEvents: v })}
      />
      <SwitchRow
        label={t('plans')}
        sub={t('plansSub')}
        checked={o.includePlans ?? true}
        onChange={(v) => setOptions({ includePlans: v })}
      />
      <SwitchRow
        label={t('announcements')}
        checked={o.includeAnnouncements}
        onChange={(v) => setOptions({ includeAnnouncements: v })}
      />
      <SwitchRow
        label={t('keep')}
        sub={t('keepSub')}
        checked={o.keepCompleted}
        onChange={(v) => setOptions({ keepCompleted: v })}
      />
      <SwitchRow
        label={t('reminders')}
        checked={o.useGoogleReminders}
        onChange={(v) => setOptions({ useGoogleReminders: v })}
      />
      <div className="border-t border-line px-4 py-3">
        <Button
          variant="ghost"
          className="border border-danger/35 text-danger"
          onClick={() => setConfirm(true)}
        >
          {t('disconnect')}
        </Button>
      </div>
      <ConfirmDialog
        open={confirm}
        title={t('disconnectTitle')}
        body={t('disconnectBody')}
        confirmLabel={t('disconnect')}
        onCancel={() => setConfirm(false)}
        onConfirm={() => {
          setConfirm(false);
          void disconnect(alsoDelete);
        }}
      >
        <label className="mt-3 flex items-center justify-between gap-3 text-body">
          {t('alsoDelete', { appName: APP_NAME })}
          <Switch checked={alsoDelete} onChange={setAlsoDelete} />
        </label>
      </ConfirmDialog>
    </SettingsCard>
  );
}

/** The mock Google consent screen: what the narrow calendar.app.created scope allows. */
function ConsentSheet({
  open,
  email,
  onClose,
  onContinue,
}: {
  open: boolean;
  email: string;
  onClose: () => void;
  onContinue: () => void;
}) {
  const t = useTranslations('settings.calendar');
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={t('consentTitle', { appName: APP_NAME })}
      header={(id) => (
        <div className="flex flex-col items-center gap-2 px-4 pt-4 pb-3 text-center">
          <GoogleG size={28} />
          <h2 id={id} className="text-h3 font-semibold">
            {t('consentTitle', { appName: APP_NAME })}
          </h2>
          <p className="text-small text-text-2">{email}</p>
        </div>
      )}
      footer={
        <div className="flex gap-2">
          <Button variant="secondary" size="lg" className="flex-1" onClick={onClose}>
            {t('cancel')}
          </Button>
          <Button size="lg" className="flex-1" onClick={onContinue}>
            {t('continue')}
          </Button>
        </div>
      }
    >
      <ul className="flex list-disc flex-col gap-2 rounded-card bg-surface py-3 pr-4 pl-8 text-body shadow-card">
        <li>{t('scope1', { appName: APP_NAME })}</li>
        <li>{t('scope2')}</li>
      </ul>
      <p className="mt-3 text-caption text-text-2">{t('mockNote')}</p>
    </Sheet>
  );
}

const APPS = ['google', 'apple', 'outlook'] as const;

/** Subscribe with a link: webcal URL with Copy, Reset, include toggles and a real .ics file. */
function SubscribeCard() {
  const t = useTranslations('settings.calendar');
  const token = useAppStore((s) => s.settings.calendarToken);
  const ics = useAppStore((s) => s.settings.ics);
  const update = useAppStore((s) => s.updateSettings);
  const items = useFeedItems();
  const now = useNow();
  const { relative } = useFormat();
  const announcements = useAppStore(
    useShallow((s) => {
      const mine = new Set(selectMyClasses(s).map((c) => c.id));
      return Object.values(s.assignments).filter(
        (a) => a.type === 'ANNOUNCEMENT' && mine.has(a.classId),
      );
    }),
  );
  const subjects = useAppStore((s) => s.subjects);
  const [copied, setCopied] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [app, setApp] = useState<(typeof APPS)[number]>('google');
  const [fetchedAt, setFetchedAt] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    if (USE_SUPABASE) void calendarLastFetched().then(setFetchedAt, () => {});
  }, [token]);
  useEffect(() => {
    if (!copied) return;
    const id = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(id);
  }, [copied]);
  const url = `${appUrl().replace(/^https?:/, 'webcal:')}/api/calendar/feed?token=${token}`;
  // One tap: the calendar app's own "subscribe" screen with the link filled in.
  const addTo = {
    apple: url,
    google: `https://calendar.google.com/calendar/render?cid=${encodeURIComponent(url)}`,
    outlook: `https://outlook.live.com/calendar/0/addfromweb?url=${encodeURIComponent(url.replace(/^webcal:/, 'https:'))}&name=${APP_NAME}`,
  };
  const download = () => {
    const file = buildIcs(
      items,
      announcements.map((a) => ({
        assignment: a,
        subject: a.subjectId ? (subjects[a.subjectId] ?? null) : null,
      })),
      ics,
      { now, appUrl: appUrl(), calendarName: APP_NAME },
    );
    const href = URL.createObjectURL(new Blob([file], { type: 'text/calendar' }));
    const a = document.createElement('a');
    a.href = href;
    a.download = t('fileName', { appName: APP_NAME.toLowerCase() });
    a.click();
    URL.revokeObjectURL(href);
  };
  return (
    <SettingsCard title={t('subscribe')} sub={t('subscribeSub')}>
      <div className="flex gap-2 px-4 pt-2 pb-3">
        <label htmlFor="feed-url" className="sr-only">
          {t('feedUrl')}
        </label>
        <input
          id="feed-url"
          readOnly
          value={url}
          onFocus={(e) => e.currentTarget.select()}
          className="h-12 min-w-0 flex-1 truncate rounded-field bg-surface-2 px-3 text-small text-text-2"
        />
        <Button className="h-12 shrink-0" onClick={async () => setCopied(await copyText(url))}>
          <CopiedLabel copied={copied} idle={t('copy')} done={t('copied')} />
        </Button>
      </div>
      <p className="px-4 pb-2 text-caption text-text-2">{t('private')}</p>
      {fetchedAt !== undefined && (
        <p className="px-4 pb-2 text-small text-text-2" aria-live="polite">
          {fetchedAt ? t('lastFetched', { when: relative(fetchedAt, now) }) : t('neverFetched')}
        </p>
      )}
      <div className="flex flex-wrap gap-2 px-4 pb-3">
        <Button variant="secondary" onClick={download}>
          {t('download')}
        </Button>
        <Button variant="ghost" onClick={() => setConfirm(true)}>
          {t('reset')}
        </Button>
      </div>
      <SwitchRow
        label={t('includePersonal')}
        checked={ics.includePersonal}
        onChange={(v) => update({ ics: { ...ics, includePersonal: v } })}
      />
      <SwitchRow
        label={t('includeAnnouncements')}
        checked={ics.includeAnnouncements}
        onChange={(v) => update({ ics: { ...ics, includeAnnouncements: v } })}
      />
      <SwitchRow
        label={t('includeEvents')}
        checked={ics.includeEvents}
        onChange={(v) => update({ ics: { ...ics, includeEvents: v } })}
      />
      <div className="border-t border-line px-4 py-3">
        <Segmented
          label={t('howTo')}
          value={app}
          onChange={setApp}
          options={APPS.map((a) => ({ value: a, label: t(`apps.${a}`) }))}
        />
        <Button
          block
          className="mt-3"
          onClick={() => {
            if (app === 'apple') location.href = addTo.apple;
            else window.open(addTo[app], '_blank', 'noopener');
          }}
        >
          {t('addTo', { app: t(`apps.${app}`) })}
        </Button>
        <p className="mt-2 text-small text-text-2">{t(`steps.${app}`)}</p>
      </div>
      <ConfirmDialog
        open={confirm}
        title={t('resetTitle')}
        body={t('resetBody')}
        confirmLabel={t('reset')}
        onCancel={() => setConfirm(false)}
        onConfirm={() => {
          setConfirm(false);
          void serverActions.resetCalendarToken();
        }}
      />
    </SettingsCard>
  );
}
