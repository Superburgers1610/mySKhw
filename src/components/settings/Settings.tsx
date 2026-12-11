'use client';

import * as motion from 'motion/react-m';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import type { ComponentType, CSSProperties, ReactNode } from 'react';
import { initials } from '@/domain/format';
import type { AppLocale } from '@/domain/types';
import { useActiveClass } from '@/hooks/useActiveClass';
import { useHydrated } from '@/hooks/useHydrated';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { useEffectiveRole } from '@/hooks/useRole';
import {
  BackIcon,
  BellIcon,
  CalendarIcon,
  ChevronIcon,
  GlobeIcon,
  HelpIcon,
  InfoIcon,
  LockIcon,
  PhoneIcon,
  ShieldIcon,
  SunIcon,
  type IconProps,
} from '@/components/icons';
import { BandCorner } from '@/components/shell/BandCorner';
import { BandPage } from '@/components/shell/BandPage';
import { Button } from '@/components/ui/Button';
import { cx } from '@/components/ui/cx';
import { dur, ease, spring } from '@/lib/motion';
import { APP_NAME, DEMO_SITE } from '@/lib/brand';
import { useAppStore } from '@/store';
import { selectIsAdmin, selectIsStaff } from '@/store/selectors';
import { AvatarPhoto } from '@/components/ui/AvatarPhoto';
import { CalendarSettings } from './CalendarSettings';
import type { Section } from './sectionList';
import { NotificationSettings } from './NotificationSettings';
import {
  AppearanceSettings,
  HelpPage,
  InstallPage,
  LanguageSettings,
  PrivacyPage,
} from './Sections';

const BODY: Record<Section, ComponentType> = {
  appearance: AppearanceSettings,
  language: LanguageSettings,
  notifications: NotificationSettings,
  calendar: CalendarSettings,
  install: InstallPage,
  help: HelpPage,
  privacy: PrivacyPage,
};

/**
 * Me and settings. Phones: the Me list and one page per section. Desktop: a rail of sections beside
 * the open section. No profile page: the header already shows who you are, and names come from
 * Google.
 */
export function Settings({ section }: { section?: Section }) {
  const hydrated = useHydrated();
  const desktop = useMediaQuery('(min-width: 1024px)');
  const staff = useAppStore(selectIsStaff);
  if (!hydrated) return <BandPage title="">{null}</BandPage>;
  // Reminders are for students (teachers don't check items off), so staff have no such page.
  if (staff && section === 'notifications') section = desktop ? 'appearance' : undefined;
  if (desktop) return <DesktopSettings section={section ?? 'appearance'} />;
  return section ? <SubPage section={section} /> : <MeList />;
}

/** The signed-in user, their role in the class in view and its name, for the Me header. */
function useMe() {
  const t = useTranslations('settings');
  const user = useAppStore((s) => s.users[s.session.userId ?? '']);
  const classId = useActiveClass();
  const className = useAppStore((s) => (classId ? s.classes[classId]?.name : undefined));
  const role = useEffectiveRole(classId);
  return {
    user,
    line: [user ? `@${user.username}` : null, role ? t(`roles.${role}`) : null]
      .filter(Boolean)
      .join(' · '),
    className,
  };
}

function Avatar({ size = 56 }: { size?: number }) {
  const user = useAppStore((s) => s.users[s.session.userId ?? '']);
  if (!user) return null;
  return (
    <span
      aria-hidden
      style={
        {
          width: size,
          height: size,
          '--subject': `var(--subject-${user.avatarColor})`,
        } as CSSProperties
      }
      className="relative flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-(--subject) text-lead font-semibold text-surface shadow-[0_0_0_3px_rgb(255_255_255/0.14)]"
    >
      {initials(user.fullName)}
      <AvatarPhoto src={user.avatarUrl} />
    </span>
  );
}

function MeList() {
  const t = useTranslations('settings');
  const router = useRouter();
  const signOut = useAppStore((s) => s.signOut);
  const { user, line, className } = useMe();
  const summary = useSummaries();
  const staff = useAppStore(selectIsStaff);
  const admin = useAppStore(selectIsAdmin);
  if (!user) return null;
  const groups: { title: string; rows: RowProps[] }[] = [
    {
      title: t('groups.app'),
      rows: [
        { section: 'appearance', Icon: SunIcon, sub: summary.appearance },
        { section: 'language', Icon: GlobeIcon, sub: summary.language },
        ...(staff
          ? []
          : [{ section: 'notifications' as const, Icon: BellIcon, sub: summary.notifications }]),
      ],
    },
    {
      title: t('groups.calendar'),
      rows: [
        {
          section: 'calendar',
          Icon: CalendarIcon,
          sub: summary.calendar,
          good: summary.calendarOn,
        },
      ],
    },
    {
      title: t('groups.more'),
      rows: [
        {
          section: 'install',
          Icon: PhoneIcon,
          sub: t('summary.install', { appName: APP_NAME }),
        },
        { section: 'help', Icon: HelpIcon },
        { section: 'privacy', Icon: ShieldIcon, sub: t('summary.privacy') },
        // School admins: the admin panel.
        ...(admin ? [{ section: 'admin' as const, Icon: LockIcon }] : []),
      ],
    },
  ];
  return (
    <BandPage
      leading={<Avatar />}
      title={user.fullName}
      actions={
        <div className="flex shrink-0 items-center gap-1">
          <BandCorner />
        </div>
      }
      band={
        <div className="-mt-1 pl-[68px] text-small text-band-text-2">
          <p className="truncate">{line}</p>
          {className && <p className="truncate">{className}</p>}
        </div>
      }
    >
      {groups.map((g) => (
        <section key={g.title} className="mb-4">
          <h2 className="mx-0.5 mb-2 text-small font-semibold text-text-2">{g.title}</h2>
          <ul className="overflow-hidden rounded-card border border-card-border bg-surface shadow-card">
            {g.rows.map((r) => (
              <MeRow key={r.section} {...r} />
            ))}
          </ul>
        </section>
      ))}
      {DEMO_SITE && <DemoNotice className="mb-4" />}
      <Button
        variant="card"
        size="lg"
        block
        className="text-danger"
        onClick={() => {
          signOut();
          router.replace('/login');
        }}
      >
        {t('signOut')}
      </Button>
      <Legal className="mt-3 text-center" />
    </BandPage>
  );
}

interface RowProps {
  section: Section | 'admin';
  Icon: ComponentType<IconProps>;
  sub?: string;
  good?: boolean;
}
function MeRow({ section, Icon, sub, good }: RowProps) {
  const t = useTranslations('settings');
  return (
    <li className="border-line not-first:border-t">
      <Link
        href={section === 'admin' ? '/admin' : `/settings/${section}`}
        className="group flex min-h-17 items-center gap-3.5 px-3.5 py-2 transition-[background-color,transform] duration-150 hover:bg-surface-2 active:scale-[.99]"
      >
        <span className="flex size-9 shrink-0 items-center justify-center rounded-chip bg-surface-2 text-text-2">
          <Icon size={18} />
        </span>
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="text-body font-semibold">{t(`sections.${section}`)}</span>
          {sub && (
            <span className={cx('truncate text-small', good ? 'text-success' : 'text-text-2')}>
              {sub}
            </span>
          )}
        </span>
        <ChevronIcon
          size={18}
          className="text-text-2 transition-transform duration-200 ease-enter group-hover:translate-x-1"
        />
      </Link>
    </li>
  );
}

/** One-line summaries under each setting. */
function useSummaries() {
  const t = useTranslations('settings');
  const tn = useTranslations('themes');
  // The language on screen, as the Language page shows it: settings.locale stays 'en' until someone
  // picks one, while a Thai browser already gets Thai.
  const locale = useLocale() as AppLocale;
  const settings = useAppStore((s) => s.settings);
  const n = settings.notifications;
  const time = settings.timeFormat ?? (locale === 'th' ? '24h' : '12h');
  const on = settings.googleCalendar.status !== 'disconnected';
  return {
    // The mode, then the theme in use for it (both for System): "Dark, Graphite".
    appearance: [
      t(`theme.${settings.theme}`),
      settings.theme !== 'dark' && tn(settings.lightTheme),
      settings.theme !== 'light' && tn(settings.darkTheme),
    ]
      .filter(Boolean)
      .join(', '),
    language: `${t(`lang.${locale}`)}, ${t(`time.${time}`)}`,
    notifications: n.enabled
      ? n.quiet
        ? t('summary.notificationsQuiet', { from: n.quiet.from, to: n.quiet.to })
        : t('summary.notificationsOn')
      : t('summary.off'),
    calendar: on ? t('summary.calendarOn') : t('summary.calendarOff'),
    calendarOn: on,
  };
}

/** A section on phones: a plain header with Back, then the section. */
function SubPage({ section }: { section: Section }) {
  const t = useTranslations('settings');
  const Body = BODY[section];
  return (
    <div className="min-h-dvh">
      <header className="flex h-14 items-center gap-1 px-2 pt-[env(safe-area-inset-top)]">
        <Link
          href="/settings"
          aria-label={t('back')}
          className="flex size-11 items-center justify-center rounded-full active:bg-surface-2"
        >
          <BackIcon size={22} />
        </Link>
        <h1 className="text-h3 font-semibold">{t(`sections.${section}`)}</h1>
      </header>
      <main className="px-4 pt-1 pb-10">
        <Body />
      </main>
    </div>
  );
}

const RAIL: Section[] = ['appearance', 'language', 'calendar', 'notifications'];
const RAIL_MORE: Section[] = ['install', 'help', 'privacy'];

function DesktopSettings({ section }: { section: Section }) {
  const t = useTranslations('settings');
  const router = useRouter();
  const signOut = useAppStore((s) => s.signOut);
  const { user, line, className } = useMe();
  const summary = useSummaries();
  const staff = useAppStore(selectIsStaff);
  const Body = BODY[section];
  if (!user) return null;
  const railSub: Partial<Record<Section, string>> = {
    appearance: summary.appearance,
    language: summary.language,
    calendar: summary.calendar,
    notifications: summary.notifications,
  };
  const item = (s: Section, sub?: string): ReactNode => (
    <li key={s}>
      <Link
        href={`/settings/${s}`}
        aria-current={s === section ? 'page' : undefined}
        className="relative flex min-h-13 flex-col justify-center rounded-row px-3.5 py-2 transition-[background-color,transform] duration-120 hover:bg-surface-2 active:scale-[.98] aria-[current=page]:hover:bg-transparent"
      >
        {/* The selected section's tint slides between rows (spring.snappy). */}
        {s === section && (
          <motion.span
            layoutId="settings-rail"
            transition={spring.snappy}
            aria-hidden
            className="absolute inset-0 rounded-row bg-accent-soft"
          />
        )}
        <span className="relative text-small font-semibold">{t(`sections.${s}`)}</span>
        {sub && <span className="relative truncate text-caption text-text-2">{sub}</span>}
      </Link>
    </li>
  );
  return (
    <BandPage
      leading={<Avatar size={60} />}
      eyebrow={t('title')}
      title={user.fullName}
      desktopAction={
        <button
          type="button"
          onClick={() => {
            signOut();
            router.replace('/login');
          }}
          className="flex h-11 cursor-pointer items-center rounded-chip border border-band-control-border bg-band-control px-4 text-small font-semibold"
        >
          {t('signOut')}
        </button>
      }
      band={
        <p className="mt-1 pl-[72px] text-small text-band-text-2">
          {[line, className].filter(Boolean).join(' · ')}
        </p>
      }
    >
      <div className="flex gap-6">
        <nav aria-label={t('title')} className="flex w-60 shrink-0 flex-col">
          <ul className="flex flex-col gap-1">
            {RAIL.filter((s) => !(staff && s === 'notifications')).map((s) => item(s, railSub[s]))}
          </ul>
          <ul className="mt-4 flex flex-col gap-1 border-t border-line pt-4">
            {RAIL_MORE.map((s) => item(s))}
          </ul>
          {DEMO_SITE && <DemoNotice className="mt-6" />}
          <Legal className="mt-6 px-1" />
        </nav>
        <div className="min-w-0 max-w-190 flex-1">
          <h2 className="sr-only">{t(`sections.${section}`)}</h2>
          {/* A section change fades the pane up 8px (dur.base, ease.out). */}
          <motion.div
            key={section}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: dur.base, ease: ease.out }}
          >
            <Body />
          </motion.div>
        </div>
      </div>
    </BandPage>
  );
}

/** The public demo (DEMO_SITE): what it is, and a reset that starts over at the role picker. */
function DemoNotice({ className }: { className?: string }) {
  const t = useTranslations('settings.demo');
  const resetDemo = useAppStore((s) => s.resetDemo);
  const signOut = useAppStore((s) => s.signOut);
  return (
    <section
      aria-labelledby="demo-notice"
      className={cx('rounded-card border border-card-border bg-surface p-4 shadow-card', className)}
    >
      <h2 id="demo-notice" className="flex items-center gap-2 text-body font-semibold">
        <InfoIcon size={18} className="shrink-0 text-text-2" />
        {t('title')}
      </h2>
      <p className="mt-1 text-small text-text-2">{t('body')}</p>
      <Button
        variant="secondary"
        block
        className="mt-3"
        onClick={() => {
          resetDemo();
          signOut();
          // A full load: a client replace loses to AuthGate's /login?next=/settings, and the next
          // role picked would open Settings.
          window.location.replace('/login');
        }}
      >
        {t('reset')}
      </Button>
    </section>
  );
}

function Legal({ className }: { className?: string }) {
  const t = useTranslations('settings');
  return (
    <p className={cx('text-caption text-text-2', className)}>
      <Link href="/privacy" className="underline underline-offset-2">
        {t('privacyPolicy')}
      </Link>{' '}
      ·{' '}
      <Link href="/terms" className="underline underline-offset-2">
        {t('terms')}
      </Link>
    </p>
  );
}
