import type { SubjectColor } from './types';

// The 10 color slots in order; PE, Art and extras use 'neutral'.
export const SUBJECT_PALETTE: SubjectColor[] = [
  'blue',
  'teal',
  'green',
  'ochre',
  'rust',
  'wine',
  'violet',
  'olive',
  'pine',
  'plum',
];
export const NEUTRAL_SUBJECTS = new Set(['art', 'pe']);

/** A new subject's color: neutral for PE and Art, else the first free slot. */
export function nextSubjectColor(name: string, used: ReadonlySet<SubjectColor>): SubjectColor {
  if (NEUTRAL_SUBJECTS.has(name.trim().toLowerCase())) return 'neutral';
  return SUBJECT_PALETTE.find((c) => !used.has(c)) ?? 'neutral';
}
