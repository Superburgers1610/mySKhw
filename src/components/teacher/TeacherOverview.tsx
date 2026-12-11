'use client';

import { useTranslations } from 'next-intl';
import { useMemo, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { formatCode } from '@/domain/classCode';
import { overviewItems, type ClassFeedItem } from '@/domain/feed';
import { isEligibleRole } from '@/domain/permissions';
import type { ClassRoom, ID } from '@/domain/types';
import { computeClassDayLoads, stripDays } from '@/domain/workload';
import { useFeedItems } from '@/hooks/useFeed';
import { useItemParam } from '@/hooks/useItemParam';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { useNow } from '@/hooks/useNow';
import { ChevronDownIcon, PlusIcon, ShareIcon } from '@/components/icons';
import { ClassSwitcher } from '@/components/class/ClassSwitcher';
import { HubAside } from '@/components/hub/HubAside';
import { Notices } from '@/components/hub/Notices';
import { WorkloadStrip } from '@/components/hub/WorkloadStrip';
import { ItemForm, type ItemFormTarget } from '@/components/item/ItemForm';
import { ItemPanel, ItemSheet } from '@/components/item/ItemDetail';
import { BandCorner } from '@/components/shell/BandCorner';
import { BandPage } from '@/components/shell/BandPage';
import { cx } from '@/components/ui/cx';
import { RollingNumber } from '@/components/ui/RollingNumber';
import { Segmented } from '@/components/ui/Segmented';
import { APP_NAME, appUrl } from '@/lib/brand';
import { shareOrCopy } from '@/lib/share';
import { useAppStore } from '@/store';
import { selectMyClasses } from '@/store/selectors';
import { useToasts } from '@/store/toasts';
import { ItemsTab } from './ItemsTab';
import { RosterPanel, RosterSheet } from './Roster';
import { StudentsTab } from './StudentsTab';
import { useOverviewParams, useOverviewStats } from './useTeacher';

/**
 * Teacher overview: replaces the hub for the class's teachers. The class workload strip, three
 * tiles, Items (progress, expand for who hasn't done it) and Students (most overdue first). Names
 * come only through the gated roster selectors: only a class's teachers see who finished what.
 */
export function TeacherOverview({ classId }: { classId: ID }) {
  const room = useAppStore((s) => s.classes[classId]);
  const now = useNow();
  if (!room) return null;
  return <Overview room={room} now={now} />;
}

function Overview({ room, now }: { room: ClassRoom; now: Date }) {
  const t = useTranslations('teacher');
  const desktop = useMediaQuery('(min-width: 1024px)');
  // The roster docks beside the overview from 1280px, like the hub's item panel; below that the
  // overview column would be squeezed to ~300px, so it opens as a sheet.
  const docked = useMediaQuery('(min-width: 1280px)');
  const { tab, setTab: setTabParam, rosterId, openRoster, closeRoster } = useOverviewParams();
  const [switched, setSwitched] = useState(false);
  const setTab = (next: typeof tab) => {
    setSwitched(true);
    setTabParam(next);
  };
  const { itemId, closeItem } = useItemParam();
  const statsOf = useOverviewStats(now);
  const stats = statsOf(room.id);
  const all = useFeedItems();
  const classItems = useMemo(
    () => all.filter((i): i is ClassFeedItem => i.kind === 'class' && i.classRoom.id === room.id),
    [all, room.id],
  );
  const items = useMemo(() => overviewItems(all, room.id, now), [all, room.id, now]);
  const classes = useAppStore(useShallow(selectMyClasses));
  const students = useAppStore(
    (s) =>
      Object.values(s.memberships).filter((m) => m.classId === room.id && isEligibleRole(m.role))
        .length,
  );
  const [switcher, setSwitcher] = useState(false);
  const [form, setForm] = useState<{ open: boolean; target: ItemFormTarget }>({
    open: false,
    target: { kind: 'new' },
  });

  // Class workload strip: every class task by its class due date.
  const settings = useAppStore((s) => s.timetableSettings[room.id]);
  const thresholds = useAppStore((s) => s.dev.thresholds);
  const assignments = useAppStore(
    useShallow((s) => Object.values(s.assignments).filter((a) => a.classId === room.id)),
  );
  const strip = useMemo(() => {
    const { days, startsNextWeek } = stripDays(now, {
      includeSaturday: !!settings?.includeSaturday,
      includeSunday: !!settings?.includeSunday,
    });
    return { loads: computeClassDayLoads(assignments, days, thresholds), startsNextWeek };
  }, [now, settings, assignments, thresholds]);
  const [day, setDay] = useState<string | null>(null);

  const rosterItem = rosterId ? classItems.find((i) => i.assignment.id === rosterId) : undefined;
  const openItem = itemId ? classItems.find((i) => i.assignment.id === itemId) : undefined;
  // Sheets stay mounted with their last item while they animate closed.
  const [shownRoster, setShownRoster] = useState(rosterItem);
  if (rosterItem && rosterItem !== shownRoster) setShownRoster(rosterItem);
  const [shownItem, setShownItem] = useState(openItem);
  if (openItem && openItem !== shownItem) setShownItem(openItem);
  const edit = (item: ClassFeedItem) =>
    setForm({ open: true, target: { kind: 'class', assignment: item.assignment } });
  const index = classes.findIndex((c) => c.id === room.id);

  const title =
    classes.length > 1 ? (
      <button
        type="button"
        onClick={() => setSwitcher(true)}
        aria-haspopup="dialog"
        aria-label={t('switchClass', { name: room.name })}
        className="-my-2 block max-w-full cursor-pointer py-2 text-left"
      >
        {/* Inline, so the chevron follows the last word when the name wraps. */}
        <span className="line-clamp-2">
          {room.name}
          <ChevronDownIcon size={18} className="ml-1.5 inline align-[-2px] opacity-80" />
        </span>
      </button>
    ) : (
      room.name
    );
  const newItem = () => setForm({ open: true, target: { kind: 'new' } });

  return (
    <BandPage
      eyebrow={
        classes.length > 1
          ? t('eyebrowMulti', { students, index: index + 1, count: classes.length })
          : t('eyebrow', { students })
      }
      title={title}
      fab
      actions={
        <div className="flex shrink-0 items-center gap-1">
          <CodeChip room={room} />
          <BandCorner />
        </div>
      }
      desktopAction={
        <button
          type="button"
          onClick={newItem}
          className="relative mr-2 flex h-11 cursor-pointer items-center gap-2 rounded-chip bg-accent-fill pr-4 pl-3 text-body font-semibold text-accent-fg shadow-glow-fab"
        >
          <PlusIcon size={18} strokeWidth={1.9} />
          {t('newItem')}
        </button>
      }
      band={
        <WorkloadStrip
          days={strip.loads}
          startsNextWeek={strip.startsNextWeek}
          items={classItems}
          selected={day ?? strip.loads[0]?.date ?? null}
          picked={day !== null}
          onSelect={setDay}
        />
      }
      aside={<HubAside items={classItems} now={now} plan={false} />}
      // Docked on the right from 1280px and sliding in, as on the student hub.
      panel={
        docked && rosterItem ? (
          <RosterPanel
            key={rosterItem.assignment.id}
            item={rosterItem}
            now={now}
            onClose={closeRoster}
            onEdit={() => edit(rosterItem)}
          />
        ) : docked && openItem ? (
          <ItemPanel
            key={openItem.assignment.id}
            item={openItem}
            now={now}
            onClose={closeItem}
            onToggle={() => {}}
            onEdit={() => edit(openItem)}
          />
        ) : undefined
      }
    >
      {/* One card split in three: three identical stat cards read as a template. */}
      <div className="grid grid-cols-3 divide-x divide-line overflow-hidden rounded-card border border-card-border bg-surface shadow-card">
        <Tile value={stats?.dueNext7d ?? 0} label={t('tiles.due')} />
        <Tile
          value={
            stats?.avgCompletion7d == null
              ? '–'
              : t('tiles.percent', { value: stats.avgCompletion7d })
          }
          label={t('tiles.done')}
        />
        <Tile
          value={stats?.studentsBehind ?? 0}
          label={t('tiles.behind')}
          onClick={() => setTab('students')}
        />
      </div>
      <Segmented
        label={t('tabs.label')}
        value={tab}
        onChange={setTab}
        className="mt-3 mb-3 lg:max-w-60"
        options={[
          { value: 'items', label: t('tabs.items') },
          { value: 'students', label: t('tabs.students') },
        ]}
      />
      {/* Switching tabs pops the new list's rows in, 30 ms apart (.tab-pop in globals.css); the
          overview's first render doesn't animate. */}
      <div key={tab} className={cx(switched && 'tab-pop')}>
        {tab === 'items' ? (
          <ItemsTab
            items={items}
            now={now}
            desktop={desktop}
            selectedId={docked ? rosterId : null}
            onOpenRoster={openRoster}
          />
        ) : (
          <StudentsTab classId={room.id} now={now} desktop={desktop} />
        )}
      </div>
      {/* Below the list, not above: the first item keeps its iPhone SE budget. */}
      <Notices now={now} className="mt-3 xl:hidden" />

      <button
        type="button"
        onClick={newItem}
        aria-label={t('fab')}
        data-fab
        className="fixed right-4 bottom-[calc(var(--nav-h)+16px)] z-(--z-fab) flex size-14 cursor-pointer items-center justify-center rounded-full bg-accent-fill text-accent-fg shadow-glow-fab transition-transform duration-120 ease-enter active:scale-[.95] lg:hidden"
      >
        <PlusIcon size={24} strokeWidth={1.9} />
      </button>

      {!docked && shownRoster && (
        <RosterSheet
          key={shownRoster.assignment.id}
          open={!!rosterItem}
          item={shownRoster}
          now={now}
          onClose={closeRoster}
          onEdit={() => edit(shownRoster)}
        />
      )}
      {!docked && shownItem && (
        <ItemSheet
          key={shownItem.assignment.id}
          open={!!openItem}
          item={shownItem}
          now={now}
          onClose={closeItem}
          onToggle={() => {}}
          onEdit={() => edit(shownItem)}
        />
      )}
      <ItemForm
        open={form.open}
        target={form.target}
        onClose={() => setForm((f) => ({ ...f, open: false }))}
      />
      <ClassSwitcher
        open={switcher}
        onClose={() => setSwitcher(false)}
        detail={(id) => {
          const s = statsOf(id);
          return s ? t('switcher.due', { count: s.dueNext7d }) : null;
        }}
        badge={(id) => {
          const behind = statsOf(id)?.studentsBehind;
          return behind ? (
            <span className="shrink-0 rounded-full bg-danger-soft px-2 text-caption font-semibold text-danger">
              {t('switcher.behind', { count: behind })}
            </span>
          ) : null;
        }}
      />
    </BandPage>
  );
}

function Tile({
  value,
  label,
  onClick,
}: {
  value: number | string;
  label: string;
  onClick?: () => void;
}) {
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      className={cx(
        'flex min-h-20 flex-col items-start px-3.5 py-3 text-left lg:px-5',
        onClick && 'cursor-pointer hover:bg-surface-2 active:bg-surface-2',
      )}
    >
      <span className="text-h2 font-medium tabular-nums">
        {/* Counts roll when live updates change them. */}
        {typeof value === 'number' ? <RollingNumber value={value} /> : value}
      </span>
      <span className="text-small leading-tight text-text-2">{label}</span>
    </Tag>
  );
}

/** The class code in the band: tap to share the join link. */
function CodeChip({ room }: { room: ClassRoom }) {
  const t = useTranslations('teacher');
  const tc = useTranslations('classPage');
  const toast = useToasts((s) => s.push);
  return (
    <button
      type="button"
      aria-label={t('shareCode', { code: formatCode(room.code) })}
      onClick={async () => {
        const r = await shareOrCopy({
          title: room.name,
          text: tc('shareText', { name: room.name, appName: APP_NAME }),
          url: `${appUrl()}/join?code=${room.code}`,
        });
        if (r === 'copied') toast({ message: tc('linkCopied') });
      }}
      className="flex h-11 shrink-0 cursor-pointer items-center gap-2 rounded-row border border-band-control-border bg-band-control px-3 text-small font-semibold tracking-wider tabular-nums"
    >
      {/* Phones: the share icon only, so the class name has room (the Class tab shows the code). */}
      <span className="hidden sm:inline">{formatCode(room.code)}</span>
      <ShareIcon size={16} />
    </button>
  );
}
