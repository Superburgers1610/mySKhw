// Hub filters. They live in the URL: ?q=lab&subject=s-chem,personal&type=TEST&class=c-g10b&completed=1
// AND across categories, OR within one.
import type { FeedItem, ID, ItemType } from './types';

export const CLASS_WIDE = 'classwide';
export const PERSONAL = 'personal';

/** Types offered in the filter sheet (announcements are notices, not feed rows). */
export type FilterType = Exclude<ItemType, 'ANNOUNCEMENT'> | 'PERSONAL';
export const FILTER_TYPES: FilterType[] = [
  'HOMEWORK',
  'TEST',
  'QUIZ',
  'PROJECT',
  'EVENT',
  'PERSONAL',
];

export interface FeedFilters {
  q: string;
  /** Subject ids, plus CLASS_WIDE and PERSONAL. */
  subjects: string[];
  types: FilterType[];
  classId: ID | null;
  /** The "Show N completed" toggle (not a filter chip). */
  completed: boolean;
}

const list = (v: string | null) => (v ? v.split(',').filter(Boolean) : []);

export function parseFilters(params: URLSearchParams): FeedFilters {
  return {
    q: params.get('q') ?? '',
    subjects: list(params.get('subject')),
    types: list(params.get('type')).filter((t): t is FilterType =>
      (FILTER_TYPES as string[]).includes(t),
    ),
    classId: params.get('class'),
    completed: params.get('completed') === '1',
  };
}

/** Writes the filters into `params` (other keys, e.g. ?item=, are kept). */
export function writeFilters(params: URLSearchParams, f: FeedFilters): URLSearchParams {
  const next = new URLSearchParams(params);
  const set = (k: string, v: string) => (v ? next.set(k, v) : next.delete(k));
  set('q', f.q);
  set('subject', f.subjects.join(','));
  set('type', f.types.join(','));
  set('class', f.classId ?? '');
  set('completed', f.completed ? '1' : '');
  return next;
}

/** Count shown on the Filters button: the sheet's own filters (type, class). */
export const sheetFilterCount = (f: FeedFilters): number => f.types.length + (f.classId ? 1 : 0);

export const hasActiveFilters = (f: FeedFilters): boolean =>
  !!f.q.trim() || f.subjects.length > 0 || sheetFilterCount(f) > 0;

/**
 * Case- and accent-insensitive. Strips only Latin combining accents (U+0300–036F): Thai vowels
 * and tone marks are combining characters too and must be kept.
 */
export const normalizeSearch = (s: string): string =>
  s.normalize('NFD').replace(/[̀-ͯ]/g, '').normalize('NFC').toLocaleLowerCase();

function searchText(i: FeedItem): string {
  return i.kind === 'class'
    ? [i.assignment.title, i.assignment.description, i.subject?.name, i.classRoom.name].join(' ')
    : [i.task.title, i.task.notes].join(' ');
}

function matchesFilters(i: FeedItem, f: FeedFilters): boolean {
  if (f.classId && (i.kind === 'personal' || i.classRoom.id !== f.classId)) return false;
  if (f.subjects.length) {
    const key = i.kind === 'personal' ? PERSONAL : (i.assignment.subjectId ?? CLASS_WIDE);
    if (!f.subjects.includes(key)) return false;
  }
  if (f.types.length) {
    const type: FilterType = i.kind === 'personal' ? 'PERSONAL' : (i.assignment.type as FilterType);
    if (!f.types.includes(type)) return false;
  }
  const q = normalizeSearch(f.q.trim());
  return !q || normalizeSearch(searchText(i)).includes(q);
}

export const filterFeed = (items: FeedItem[], f: FeedFilters): FeedItem[] =>
  items.filter((i) => matchesFilters(i, f));
