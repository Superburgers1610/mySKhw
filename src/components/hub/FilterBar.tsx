'use client';

import * as motion from 'motion/react-m';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import {
  CLASS_WIDE,
  FILTER_TYPES,
  PERSONAL,
  sheetFilterCount,
  type FeedFilters,
  type FilterType,
} from '@/domain/filter';
import type { ClassRoom, Subject } from '@/domain/types';
import { ChevronIcon, FilterIcon, SearchIcon } from '@/components/icons';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { IconButton } from '@/components/ui/IconButton';
import { Sheet } from '@/components/ui/Sheet';
import { TypeIcon } from '@/components/item/TypeIcon';
import { useReducedMotion } from '@/hooks/useReducedMotion';

const SEARCH_DEBOUNCE_MS = 150;

interface FilterBarProps {
  filters: FeedFilters;
  setFilters: (patch: Partial<FeedFilters>) => void;
  subjects: Subject[];
  classes: ClassRoom[];
  /** Rows that would show with the current filters (for the sheet's "Show N items"). */
  resultCount: number;
}

/**
 * One sticky 44 px row: search · subject chips (scrolling) · Filters. On phones the search is an
 * icon that expands across the row; from 768 px the field is always visible.
 */
export function FilterBar({ filters, setFilters, subjects, classes, resultCount }: FilterBarProps) {
  const t = useTranslations('filters');
  const [searching, setSearching] = useState(false);
  const [q, setQ] = useState(filters.q);
  const [sheetOpen, setSheetOpen] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  // The field is local for instant typing; the URL gets it debounced. `written` is the last value
  // the URL and the field agreed on, so an outside change (Clear all, back button) resets the field.
  const [written, setWritten] = useState(filters.q);
  if (filters.q !== written) {
    setWritten(filters.q);
    setQ(filters.q);
  }
  useEffect(() => {
    if (q === written) return;
    const id = setTimeout(() => {
      setWritten(q);
      setFilters({ q });
    }, SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(id);
  }, [q, written, setFilters]);

  // "/" focuses search on desktop, unless the user is typing somewhere.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (e.key !== '/' || el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))
        return;
      e.preventDefault();
      setSearching(true);
      requestAnimationFrame(() => inputRef.current?.focus());
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // A chip picked while this row is stuck at the top doesn't slide its pill: a shorter list then
  // pulls the page up and unsticks the row, and the shared pill would fly in from where it was.
  const bar = useRef<HTMLDivElement>(null);
  const [slide, setSlide] = useState(true);
  const pick = (next: Parameters<typeof setFilters>[0]) => {
    const el = bar.current;
    setSlide(!el || el.getBoundingClientRect().top > parseFloat(getComputedStyle(el).top) + 1);
    setFilters(next);
  };
  const toggleSubject = (id: string) =>
    pick({
      subjects: filters.subjects.includes(id)
        ? filters.subjects.filter((s) => s !== id)
        : [...filters.subjects, id],
    });
  const sheetCount = sheetFilterCount(filters);
  // One pill slides between chips while at most one subject is picked; several get their own fills.
  const pill = slide && filters.subjects.length <= 1 ? 'chip-selected' : undefined;
  const expanded = searching || !!q;

  const chips: { id: string; label: string }[] = [
    ...subjects.map((s) => ({ id: s.id, label: s.name })),
    { id: CLASS_WIDE, label: t('classWide') },
    { id: PERSONAL, label: t('personal') },
  ];

  return (
    <div
      ref={bar}
      className="sticky top-(--header-h) z-(--z-sticky) -mx-4 mt-2 flex h-11 items-center gap-0.5 bg-ground px-4"
    >
      <div
        className={`${expanded ? 'flex' : 'hidden'} min-w-0 flex-1 items-center md:flex md:max-w-56 md:flex-none`}
      >
        <label className="relative flex h-11 min-w-0 flex-1 items-center">
          <span className="sr-only">{t('search')}</span>
          <SearchIcon size={18} className="pointer-events-none absolute left-3.5 text-text-2" />
          <input
            ref={inputRef}
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={t('searchPlaceholder')}
            // At rest it matches the chips (white, faint edge, card-sm); the strong outline comes
            // with focus. The icon and placeholder mark it as a field meanwhile.
            className="h-9 w-full min-w-0 rounded-chip border border-card-border bg-surface pr-4 pl-10 text-body shadow-card-sm placeholder:text-text-2 focus:border-(--field-focus) focus:shadow-field-ring focus:outline-none"
          />
        </label>
        <button
          type="button"
          onClick={() => {
            setQ('');
            setFilters({ q: '' });
            setSearching(false);
          }}
          className="h-11 shrink-0 cursor-pointer px-3 text-body text-accent md:hidden"
        >
          {t('cancelSearch')}
        </button>
      </div>

      {!expanded && (
        <IconButton
          label={t('search')}
          icon={<SearchIcon size={18} />}
          onClick={() => {
            setSearching(true);
            requestAnimationFrame(() => inputRef.current?.focus());
          }}
          className="md:hidden"
        />
      )}

      <ChipScroller label={t('subjects')} className={expanded ? 'hidden md:flex' : 'flex'}>
        {/* "All" is selected while no subject is: it clears the subject filter. */}
        <Chip
          pressed={filters.subjects.length === 0}
          onClick={() => pick({ subjects: [] })}
          layoutId={pill}
        >
          {t('all')}
        </Chip>
        {chips.map((c) => (
          <Chip
            key={c.id}
            pressed={filters.subjects.includes(c.id)}
            onClick={() => toggleSubject(c.id)}
            layoutId={pill}
          >
            {c.label}
          </Chip>
        ))}
      </ChipScroller>

      <IconButton
        label={sheetCount ? t('openActive', { count: sheetCount }) : t('open')}
        icon={<FilterIcon size={18} />}
        badge={sheetCount}
        onClick={() => setSheetOpen(true)}
      />

      <FilterSheet
        open={sheetOpen}
        onClose={() => setSheetOpen(false)}
        filters={filters}
        setFilters={setFilters}
        classes={classes}
        resultCount={resultCount}
      />
    </div>
  );
}

/**
 * The subject chips scroll sideways: touch swipes, and with a mouse the wheel scrolls the row. An
 * arrow shows at each edge that has more chips, and the edge fades only while more lies beyond it.
 * Keyboard users tab along and the row follows.
 */
function ChipScroller({
  label,
  className,
  children,
}: {
  label: string;
  className: string;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();
  const [edges, setEdges] = useState({ start: false, end: false });

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => {
      const max = el.scrollWidth - el.clientWidth;
      setEdges({ start: el.scrollLeft > 1, end: el.scrollLeft < max - 1 });
    };
    // A vertical wheel moves the row while it can still move that way; at an end the page scrolls.
    const onWheel = (e: WheelEvent) => {
      if (Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
      const max = el.scrollWidth - el.clientWidth;
      if ((e.deltaY < 0 && el.scrollLeft <= 0) || (e.deltaY > 0 && el.scrollLeft >= max)) return;
      e.preventDefault();
      el.scrollLeft += e.deltaY;
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    el.addEventListener('scroll', update, { passive: true });
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      ro.disconnect();
      el.removeEventListener('scroll', update);
      el.removeEventListener('wheel', onWheel);
    };
  }, []);

  const page = (dir: 1 | -1) =>
    ref.current?.scrollBy({
      left: dir * ref.current.clientWidth * 0.7,
      behavior: reduce ? 'auto' : 'smooth',
    });
  const fade = (on: boolean) => (on ? 'transparent' : 'black');
  const arrow =
    'absolute inset-y-0 hidden w-11 cursor-pointer items-center pointer-fine:flex [&>span]:flex [&>span]:size-8 [&>span]:items-center [&>span]:justify-center [&>span]:rounded-full [&>span]:border [&>span]:border-card-border [&>span]:bg-surface [&>span]:text-text-2 [&>span]:shadow-card-sm hover:[&>span]:text-ink';

  return (
    <div className={`${className} relative min-w-0 flex-1`}>
      {/* layoutScroll: the shared chip pill measures correctly while the row is scrolled. */}
      <motion.div
        ref={ref}
        layoutScroll
        role="group"
        aria-label={label}
        className="flex min-w-0 flex-1 gap-1.5 overflow-x-auto [scrollbar-width:none]"
        style={{
          maskImage: `linear-gradient(to right, ${fade(edges.start)}, black 32px, black calc(100% - 32px), ${fade(edges.end)})`,
        }}
      >
        {children}
        <span aria-hidden className="w-4 shrink-0" />
      </motion.div>
      {edges.start && (
        <button
          type="button"
          tabIndex={-1}
          aria-hidden
          onClick={() => page(-1)}
          className={`${arrow} left-0 justify-start`}
        >
          <span>
            <ChevronIcon size={16} className="-scale-x-100" />
          </span>
        </button>
      )}
      {edges.end && (
        <button
          type="button"
          tabIndex={-1}
          aria-hidden
          onClick={() => page(1)}
          className={`${arrow} right-0 justify-end`}
        >
          <span>
            <ChevronIcon size={16} />
          </span>
        </button>
      )}
    </div>
  );
}

function FilterSheet({
  open,
  onClose,
  filters,
  setFilters,
  classes,
  resultCount,
}: Omit<FilterBarProps, 'subjects'> & { open: boolean; onClose: () => void }) {
  const t = useTranslations();
  const toggleType = (type: FilterType) =>
    setFilters({
      types: filters.types.includes(type)
        ? filters.types.filter((x) => x !== type)
        : [...filters.types, type],
    });
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={t('filters.label')}
      footer={
        <div className="flex items-center gap-2">
          <Button
            variant="ghost"
            size="lg"
            onClick={() => setFilters({ types: [], classId: null, subjects: [], q: '' })}
          >
            {t('filters.clearAll')}
          </Button>
          <Button size="lg" className="flex-1" onClick={onClose}>
            {t('filters.showItems', { count: resultCount })}
          </Button>
        </div>
      }
    >
      <fieldset>
        <legend className="mb-2 text-small font-semibold text-text-2">{t('filters.type')}</legend>
        <div className="flex flex-wrap gap-x-2">
          {FILTER_TYPES.map((type) => (
            <Chip
              key={type}
              pressed={filters.types.includes(type)}
              onClick={() => toggleType(type)}
            >
              <TypeIcon type={type} size={16} />
              {t(`types.${type}`)}
            </Chip>
          ))}
        </div>
      </fieldset>
      {classes.length > 1 && (
        <fieldset className="mt-5">
          <legend className="mb-2 text-small font-semibold text-text-2">
            {t('filters.class')}
          </legend>
          <div role="radiogroup" className="flex flex-wrap gap-x-2">
            {[{ id: null, name: t('filters.allClasses') }, ...classes].map((c) => (
              <Chip
                key={c.id ?? 'all'}
                radio
                layoutId="chip-selected-class"
                pressed={filters.classId === c.id}
                onClick={() => setFilters({ classId: c.id, subjects: [] })}
              >
                {c.name}
              </Chip>
            ))}
          </div>
        </fieldset>
      )}
    </Sheet>
  );
}
