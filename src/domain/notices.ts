// Pinned notices: announcements sit above the feed, not in it.
import { addDays } from 'date-fns';
import { dayDiff } from './dates';
import type { Assignment, ID } from './types';

/** Days an undated notice stays up after it's posted. */
const UNDATED_NOTICE_DAYS = 14;

/**
 * Unexpired announcements from `classIds`, newest first. A dated notice expires the day after its
 * date; an undated one after 14 days, unless pinned.
 */
export function activeNotices(
  assignments: Assignment[],
  classIds: ReadonlySet<ID>,
  now: Date,
): Assignment[] {
  return assignments
    .filter((a) => a.type === 'ANNOUNCEMENT' && classIds.has(a.classId))
    .filter((a) =>
      a.dueDate
        ? dayDiff(a.dueDate, now) >= 0
        : a.pinned || addDays(new Date(a.createdAt), UNDATED_NOTICE_DAYS) > now,
    )
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}
