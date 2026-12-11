'use client';

import * as motion from 'motion/react-m';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useMemo, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import {
  ChevronIcon,
  ClassIcon,
  HubIcon,
  LockIcon,
  MeIcon,
  OverviewIcon,
  PlusIcon,
  ScheduleIcon,
  TimetableIcon,
} from '@/components/icons';
import { AvatarPhoto } from '@/components/ui/AvatarPhoto';
import { cx } from '@/components/ui/cx';
import { initials } from '@/domain/format';
import { useActiveClass } from '@/hooks/useActiveClass';
import { useCan } from '@/hooks/useRole';
import { useScrub } from '@/hooks/useScrub';
import { useAppStore } from '@/store';
import { spring } from '@/lib/motion';
import { selectIsAdmin, selectTeachingClasses } from '@/store/selectors';
import { Wordmark } from './Wordmark';

const MotionLink = motion.create(Link);

/** The indicators' slide: quick, with a hint of overshoot. */
const SLIDE =
  'transition-[transform,opacity] duration-300 ease-[cubic-bezier(0.3,1.2,0.5,1)] motion-reduce:transition-none';

/**
 * Hub, Calendar, Timetable, Class, Me. Bottom tabs below 1024 px; from 1024 px a floating card:
 * 16px from the window's left and bottom edges, its top level with the band card, the user row at
 * its bottom. Active = the accent on a soft tint.
 *
 * The tint is one element that slides to the new tab, so the eye follows where you went; a press
 * scales the link slightly and springs back. On desktop a hover highlight glides after the pointer.
 * The slides are CSS transforms by index, not shared layout animations: the nav is fixed, and a
 * navigation that scrolls the page made those fly in from off-screen.
 */
export function AppNav() {
  const t = useTranslations('nav');
  const tc = useTranslations('common');
  const pathname = usePathname();
  const activeClassId = useAppStore((s) => s.ui.activeClassId);
  const isTeacher = useCan('overview.view', activeClassId);

  const tabs = [
    isTeacher
      ? { href: '/dashboard', label: t('overview'), Icon: OverviewIcon }
      : { href: '/dashboard', label: t('hub'), Icon: HubIcon },
    { href: '/dashboard/schedule', label: t('schedule'), Icon: ScheduleIcon },
    { href: '/dashboard/timetable', label: t('timetable'), Icon: TimetableIcon },
    { href: '/dashboard/class', label: t('class'), Icon: ClassIcon },
    { href: '/settings', label: t('me'), Icon: MeIcon },
  ];
  const [hovered, setHovered] = useState(-1);
  const isActive = (href: string) =>
    href === '/dashboard' ? pathname === href : pathname.startsWith(href);
  const active = tabs.findIndex((tab) => isActive(tab.href));
  const router = useRouter();
  // The tab just picked holds the highlight until its page arrives; otherwise it would spring back
  // to the old tab and then forward again.
  const [picked, setPicked] = useState<{ i: number; from: string } | null>(null);
  const { preview: dockPreview, rowProps: dockRow } = useScrub(tabs.length, (i) => {
    if (i === active) return;
    setPicked({ i, from: pathname });
    router.push(tabs[i]!.href);
  });
  const dockAt = dockPreview ?? (picked?.from === pathname ? picked.i : active);

  return (
    <>
      {/* Phones: a floating dock like the desktop card, 64px tall and 8px off the edges (72px and
          12px on tall phones). The highlight covers icon and label. Press, drag and release across
          the tabs (useScrub): the highlight follows the finger and the tab under it lifts; releasing
          opens that tab. A plain tap still works; keyboards use the links. */}
      <nav
        aria-label={tc('mainNav')}
        className="fixed inset-x-2 bottom-[max(8px,env(safe-area-inset-bottom))] z-(--z-nav) h-16 rounded-panel tall:inset-x-3 tall:bottom-[max(12px,env(safe-area-inset-bottom))] tall:h-18 border border-card-border bg-surface p-1 shadow-card lg:hidden"
      >
        <div className="relative h-full">
          <motion.span
            aria-hidden
            initial={false}
            animate={{ x: `${Math.max(dockAt, 0) * 100}%`, scale: dockPreview !== null ? 0.95 : 1 }}
            transition={spring.springy}
            className={cx(
              'pointer-events-none absolute inset-y-0 left-0 w-1/5 rounded-card bg-accent-soft',
              dockAt < 0 && 'opacity-0',
            )}
          />
          <ul {...dockRow} className="relative grid h-full grid-cols-5">
            {tabs.map(({ href, label, Icon }, i) => (
              <li key={href} className="min-w-0">
                <Link
                  href={href}
                  aria-current={i === active ? 'page' : undefined}
                  // Pointer presses open the tab through useScrub; this is keyboards. A link would
                  // start the browser's own drag and cancel the press, so it doesn't drag.
                  onClick={(e) => e.detail !== 0 && e.preventDefault()}
                  draggable={false}
                  className={cx(
                    'flex h-full flex-col items-center justify-center gap-0.5 rounded-card text-caption font-medium [-webkit-tap-highlight-color:transparent]',
                    i === dockAt ? 'font-semibold text-accent' : 'text-text-2',
                  )}
                >
                  <motion.span
                    animate={{ y: i === dockPreview ? -2 : 0, scale: i === dockPreview ? 1.1 : 1 }}
                    transition={spring.springy}
                    className="flex h-7 items-center"
                  >
                    <Icon size={24} />
                  </motion.span>
                  <span className="max-w-full truncate px-0.5">{label}</span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </nav>

      <nav
        aria-label={tc('mainNav')}
        className="fixed top-6 bottom-4 left-4 z-(--z-nav) hidden w-56 flex-col overflow-y-auto rounded-panel border border-card-border bg-surface px-2 pt-5 pb-2 text-ink shadow-card lg:flex"
      >
        <span className="mb-6 self-start px-3">
          <Wordmark className="text-h3" />
        </span>
        {/* Items are 44px apart by 2px: the tints move by (100% + 2px) per item. */}
        <div className="relative">
          <span
            aria-hidden
            style={{ transform: `translateY(calc(${Math.max(hovered, 0)} * (100% + 2px)))` }}
            className={cx(
              'pointer-events-none absolute inset-x-0 top-0 h-11 rounded-field bg-surface-2',
              SLIDE,
              (hovered < 0 || hovered === active) && 'opacity-0',
            )}
          />
          <span
            aria-hidden
            style={{ transform: `translateY(calc(${Math.max(active, 0)} * (100% + 2px)))` }}
            className={cx(
              'pointer-events-none absolute inset-x-0 top-0 h-11 rounded-field bg-accent-soft',
              SLIDE,
              active < 0 && 'opacity-0',
            )}
          />
          <ul className="relative flex flex-col gap-0.5" onPointerLeave={() => setHovered(-1)}>
            {tabs.map(({ href, label, Icon }, i) => (
              <li key={href}>
                <MotionLink
                  href={href}
                  aria-current={i === active ? 'page' : undefined}
                  onPointerEnter={() => setHovered(i)}
                  whileTap={{ scale: 0.97 }}
                  transition={spring.snappy}
                  className="flex h-11 items-center gap-3 rounded-field px-3 text-body font-medium text-text-2 transition-colors duration-120 hover:text-ink aria-[current=page]:font-semibold aria-[current=page]:text-accent"
                >
                  <Icon size={20} />
                  <span>{label}</span>
                </MotionLink>
              </li>
            ))}
          </ul>
        </div>
        <YourClasses />
        <AdminLink />
        <UserFooter />
      </nav>
    </>
  );
}

/** Teachers: the classes they teach, to switch between them. */
function YourClasses() {
  const t = useTranslations('shell');
  const tc = useTranslations('classPage');
  const slices = useAppStore(
    useShallow((s) => ({
      memberships: s.memberships,
      classes: s.classes,
      session: s.session,
      dev: s.dev,
    })),
  );
  const classes = useMemo(() => selectTeachingClasses(slices), [slices]);
  const activeClassId = useAppStore((s) => s.ui.activeClassId);
  const setActiveClass = useAppStore((s) => s.setActiveClass);
  if (classes.length === 0) return null;
  return (
    <section aria-labelledby="your-classes" className="mt-5">
      <div className="flex items-center justify-between pr-1 pl-3">
        <h2 id="your-classes" className="text-caption font-semibold text-text-2">
          {t('yourClasses')}
        </h2>
        <Link
          href="/onboarding?step=create"
          aria-label={t('createClass')}
          className="flex size-11 items-center justify-center rounded-chip text-accent hover:bg-surface-2"
        >
          <span className="flex size-7 items-center justify-center rounded-chip border border-card-border bg-surface">
            <PlusIcon size={16} />
          </span>
        </Link>
      </div>
      <ul className="flex flex-col gap-0.5">
        {classes.map((c) => (
          <li key={c.id}>
            <button
              type="button"
              aria-pressed={c.id === activeClassId}
              onClick={() => setActiveClass(c.id)}
              className="flex min-h-11 w-full cursor-pointer flex-col justify-center rounded-field px-3 py-1 text-left hover:bg-surface-2 aria-pressed:bg-accent-soft"
            >
              <span className="text-small font-medium">{c.name}</span>
              <span className="text-caption text-text-2">
                {t('classLine', {
                  students: t('students', { count: c.students }),
                  role: tc(c.owner ? 'roles.owner' : 'roles.coTeacher'),
                })}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** School admins: the admin panel, under the classes. */
function AdminLink() {
  const t = useTranslations('nav');
  const admin = useAppStore(selectIsAdmin);
  if (!admin) return null;
  return (
    <Link
      href="/admin"
      className="mt-5 flex h-11 items-center gap-3 rounded-field px-3 text-body font-medium text-text-2 hover:bg-surface-2 hover:text-ink"
    >
      <LockIcon size={20} />
      {t('admin')}
    </Link>
  );
}

/**
 * The signed-in user at the bottom of the card, a link to Me: name, and the class in view (or
 * "Teacher" if they teach it). Follows the class in view, like the Me header on phones.
 */
function UserFooter() {
  const t = useTranslations('shell');
  const user = useAppStore((s) => (s.session.userId ? s.users[s.session.userId] : undefined));
  const classId = useActiveClass();
  const className = useAppStore((s) => (classId ? s.classes[classId]?.name : undefined));
  const teaches = useCan('overview.view', classId);
  if (!user) return null;
  return (
    <div className="mt-auto border-t border-line pt-2">
      <Link
        href="/settings"
        className="group flex min-h-14 items-center gap-3 rounded-field px-2 py-2.5 hover:bg-surface-2"
      >
        <span
          aria-hidden
          className="relative flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-full bg-surface-2 text-small font-semibold group-hover:bg-surface"
        >
          {initials(user.fullName)}
          <AvatarPhoto src={user.avatarUrl} />
        </span>
        <span className="flex min-w-0 flex-col">
          <span className="truncate text-small font-semibold">{user.fullName}</span>
          <span className="truncate text-caption text-text-2">
            {teaches ? t('teacher') : className}
          </span>
        </span>
        <ChevronIcon size={18} className="ml-auto shrink-0 text-text-2" />
      </Link>
    </div>
  );
}
