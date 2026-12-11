'use client';

import { useTranslations } from 'next-intl';
import { useSwipe } from '@/hooks/useSwipe';
import {
  useLayoutEffect,
  useRef,
  type CSSProperties,
  type MouseEvent,
  type PointerEvent,
  type RefObject,
} from 'react';
import { isCompletedItem, titleOf } from '@/domain/feed';
import { DAY_MIN, layoutDay, type DayEvents } from '@/domain/planner';
import { clockOf } from '@/domain/schedule';
import type { FeedItem, PlanBlock } from '@/domain/types';
import { useFormat } from '@/hooks/useFormat';
import { CalendarIcon } from '@/components/icons';
import { cx } from '@/components/ui/cx';
import { PAD, PX, type DragSpec, type DragState, type Span } from './usePlanDrag';

/** The hour labels' column. */
const LABEL = 56;
const HOURS = Array.from({ length: 24 }, (_, h) => h);
const TIME = 'text-caption leading-4.5 text-text-2';

export interface Planned {
  block: PlanBlock;
  item: FeedItem;
}

interface TimelineProps {
  box: RefObject<HTMLDivElement | null>;
  height: number | undefined;
  day: string;
  /** Minutes from midnight now, when the day is today (the now line). */
  nowMin: number | null;
  /** Where the view opens (minutes): now, or the end of school. Read once; key the timeline by day. */
  scrollTo: number;
  school: { start: number; end: number } | null;
  planned: Planned[];
  selected: string | null;
  drag: DragState | null;
  /** Pick up a block (moving or, by an edge, stretching it); `hold` = a finger holds first. */
  onGrab: (e: PointerEvent, spec: DragSpec, hold: boolean) => void;
  onTap: (e: MouseEvent, planned: Planned) => void;
  /** A tap on an empty time (to the half hour below it). */
  onEmpty: (minute: number) => void;
  /** The day's timed events (a trip): beside the plan, dashed, opening the item. */
  events: DayEvents['timed'];
  onEvent: (item: FeedItem) => void;
  /** While picking work for an empty time: that time, marked. */
  pick: number | null;
  /** A finger swiped sideways: the next (1) or previous (-1) day. */
  onSwipe: (dir: 1 | -1) => void;
}

/** The Planner's day: hours, the school day, now, and the planned work, in a scroll box. */
export function Timeline({
  box,
  height,
  day,
  nowMin,
  scrollTo,
  school,
  planned,
  selected,
  drag,
  onGrab,
  onTap,
  onEmpty,
  events,
  onEvent,
  pick,
  onSwipe,
}: TimelineProps) {
  const t = useTranslations('planner');
  const { clock } = useFormat();

  // Each day (the parent keys the timeline by day) opens on now, or where the evening starts;
  // later minutes don't move it.
  // (On desktop the box only scrolls once its height is measured.)
  const opensAt = useRef<number | null>(scrollTo);
  useLayoutEffect(() => {
    const el = box.current;
    if (opensAt.current === null || !el || el.scrollHeight <= el.clientHeight) return;
    el.scrollTo({ top: Math.max(0, PAD + opensAt.current * PX - 24) });
    opensAt.current = null;
  }, [box, height]);

  // What's being dragged shows where it would land; the rest make room beside it.
  const moving = drag && drag.spec.kind !== 'new' ? drag.spec.block.id : null;
  const spans = planned.map(({ block }) => ({
    id: block.id,
    ...(block.id === moving && drag?.at ? drag.at : { start: block.start, minutes: block.minutes }),
  }));
  const ghost = drag?.spec.kind === 'new' && drag.at ? { id: '', ...drag.at } : null;
  const busy = events.map((e, i) => ({ id: `e${i}`, start: e.start, minutes: e.minutes }));
  const layout = layoutDay([...busy, ...spans, ...(ghost ? [ghost] : [])]);
  // A quick sideways swipe changes the day (the arrows do it too); a drag never does.
  const swipe = useSwipe(onSwipe);
  const place = (s: Span & { id: string }): CSSProperties => {
    const { col, cols } = layout.get(s.id) ?? { col: 0, cols: 1 };
    return {
      top: PAD + s.start * PX,
      height: Math.max(14, s.minutes * PX - 2),
      left: `calc(${LABEL}px + (100% - ${LABEL + 8}px) * ${col / cols})`,
      width: `calc((100% - ${LABEL + 8}px) / ${cols} - 4px)`,
    };
  };

  return (
    <div
      ref={box}
      data-timeline
      style={{ height }}
      {...swipe}
      className="relative h-full overflow-y-auto overscroll-contain border-t border-line"
    >
      <div
        className="relative"
        style={{ height: PAD * 2 + DAY_MIN * PX }}
        onClick={(e) => {
          if (e.target !== e.currentTarget) return;
          const m = (e.clientY - e.currentTarget.getBoundingClientRect().top - PAD) / PX;
          onEmpty(Math.min(DAY_MIN - 30, Math.max(0, Math.floor(m / 30) * 30)));
        }}
      >
        {HOURS.map((h) => (
          <div
            key={h}
            aria-hidden
            className="pointer-events-none absolute right-0 border-t border-line"
            style={{ top: PAD + h * 60 * PX, left: LABEL - 4 }}
          >
            <span className="absolute -top-2.5 right-full w-13 pr-2 text-right text-caption leading-5 whitespace-nowrap text-text-2 tabular-nums">
              {/* "3 PM", not "3:00 PM": the column fits it on one line. */}
              {clock(clockOf(h * 60)).replace(/:00(?=\s?[AP]M)/i, '')}
            </span>
          </div>
        ))}
        {school && (
          <div
            className="pointer-events-none absolute right-1 flex items-end rounded-field border border-dashed border-field-border px-3 py-2 text-small text-text-2"
            style={{
              top: PAD + school.start * PX,
              height: (school.end - school.start) * PX,
              left: LABEL,
            }}
          >
            {t('school', { start: clock(clockOf(school.start)), end: clock(clockOf(school.end)) })}
          </div>
        )}
        {nowMin !== null && (
          <div
            aria-hidden
            className="pointer-events-none absolute right-0 z-1 h-0.5 bg-pink-dot"
            style={{ top: PAD + nowMin * PX - 1, left: LABEL - 4 }}
          >
            <span className="absolute -top-1 -left-1 size-2.5 rounded-full bg-pink-dot shadow-today" />
          </div>
        )}
        {events.map((e, i) => (
          <button
            key={i}
            type="button"
            onClick={() => onEvent(e.item)}
            aria-haspopup="dialog"
            className="absolute flex flex-col overflow-hidden rounded-field border border-dashed border-field-border bg-ground/70 px-2 py-1 text-left"
            style={place(busy[i]!)}
          >
            <span className="flex min-w-0 items-center gap-1.5 text-small leading-4.5 font-medium text-text-2">
              <CalendarIcon size={14} className="shrink-0" />
              <span className="truncate">{titleOf(e.item)}</span>
            </span>
            {e.minutes * PX >= 44 && <Range day={day} span={e} className={TIME} />}
          </button>
        ))}
        {pick !== null && (
          <div
            aria-hidden
            className="pointer-events-none absolute rounded-field border-2 border-dashed border-accent bg-accent-soft/60 px-2 py-1"
            style={{
              ...place({ id: '', start: pick, minutes: 30 }),
              left: LABEL,
              width: `calc(100% - ${LABEL + 4}px)`,
            }}
          >
            <span className="text-caption font-medium text-accent tabular-nums">
              {clock(clockOf(pick))}
            </span>
          </div>
        )}
        {planned.map((p, i) => (
          <Block
            key={p.block.id}
            planned={p}
            day={day}
            span={spans[i]!}
            style={place(spans[i]!)}
            selected={selected === p.block.id}
            lifted={moving === p.block.id}
            onGrab={onGrab}
            onTap={onTap}
          />
        ))}
        {ghost && drag?.spec.kind === 'new' && (
          <div
            aria-hidden
            className="pointer-events-none absolute rounded-field border-2 border-dashed border-accent bg-accent-soft/60 px-2 py-1"
            style={place(ghost)}
          >
            <Range day={day} span={ghost} className="text-caption font-medium text-accent" />
          </div>
        )}
      </div>
    </div>
  );
}

function Range({ day, span, className }: { day: string; span: Span; className?: string }) {
  const { range } = useFormat();
  const at = (min: number) => new Date(new Date(`${day}T00:00:00`).getTime() + min * 60_000);
  return (
    <span className={cx('block truncate tabular-nums', className)}>
      {range(at(span.start), at(span.start + span.minutes))}
    </span>
  );
}

function Block({
  planned: p,
  day,
  span,
  style,
  selected,
  lifted,
  onGrab,
  onTap,
}: {
  planned: Planned;
  day: string;
  span: Span;
  style: CSSProperties;
  selected: boolean;
  lifted: boolean;
  onGrab: TimelineProps['onGrab'];
  onTap: TimelineProps['onTap'];
}) {
  const t = useTranslations('planner');
  const tt = useTranslations('types');
  const { range } = useFormat();
  const { block, item } = p;
  const done = isCompletedItem(item);
  const subject = item.kind === 'class' ? item.subject : null;
  const tall = span.minutes * PX >= 44;
  const lines = Math.floor((span.minutes * PX - 8) / 18);
  const where = (
    <span
      className={cx(
        'block truncate text-caption leading-4.5',
        subject ? 'font-medium text-(--subject)' : 'text-text-2',
      )}
      style={
        subject ? ({ '--subject': `var(--subject-${subject.color})` } as CSSProperties) : undefined
      }
    >
      {subject?.name ?? tt('PERSONAL')}
    </span>
  );
  const at = (min: number) => new Date(new Date(`${day}T00:00:00`).getTime() + min * 60_000);
  const label = t('blockLabel', {
    title: titleOf(item),
    time: range(at(span.start), at(span.start + span.minutes)),
  });
  // Stretching by an edge: a selected block's handles (and on a mouse, any block's on hover).
  const edge = (where: 'top' | 'bottom') => (
    <span
      aria-hidden
      data-edge={where}
      onPointerDown={(e) => {
        e.stopPropagation();
        onGrab(e, { kind: where, block }, false);
      }}
      className={cx(
        'absolute left-1/2 z-2 h-11 w-11 -translate-x-1/2 cursor-ns-resize touch-none items-center justify-center',
        where === 'top' ? '-top-5.5' : '-bottom-5.5',
        selected || lifted ? 'flex' : 'hidden pointer-fine:group-hover:flex',
      )}
    >
      <span className="h-1.5 w-8 rounded-full bg-accent shadow-glow-selected" />
    </span>
  );
  return (
    <div className={cx('group absolute', (selected || lifted) && 'z-3')} style={style}>
      <button
        type="button"
        aria-label={label}
        aria-haspopup="dialog"
        data-block={block.id}
        onPointerDown={(e) => onGrab(e, { kind: 'move', block }, !selected)}
        onClick={(e) => {
          e.stopPropagation();
          onTap(e, p);
        }}
        onContextMenu={(e) => e.preventDefault()}
        className={cx(
          'flex size-full cursor-pointer flex-col overflow-hidden rounded-field border bg-surface px-2 text-left shadow-card-sm transition-[transform,box-shadow] duration-150 select-none [-webkit-touch-callout:none]',
          tall ? 'py-1' : 'justify-center',
          selected || lifted
            ? 'border-accent outline-2 -outline-offset-1 outline-accent'
            : 'border-card-border',
          lifted && 'scale-[1.02] shadow-float motion-reduce:scale-100',
          selected && 'touch-none',
        )}
      >
        <span
          className={cx(
            'block truncate text-small leading-4.5',
            done ? 'text-text-2 line-through' : 'font-medium text-ink',
          )}
        >
          {titleOf(item)}
        </span>
        {/* Then the subject (its color on the text), and the time when there's room; while it's
            dragged, the time comes first. */}
        {tall && (lifted ? <Range day={day} span={span} className={TIME} /> : where)}
        {lines >= 3 && !lifted && <Range day={day} span={span} className={TIME} />}
      </button>
      {edge('top')}
      {edge('bottom')}
    </div>
  );
}
