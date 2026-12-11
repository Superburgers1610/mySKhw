import { describe, expect, it } from 'vitest';
import { dayDiff, dayKey, weekdayOf } from './dates';
import {
  formatDate,
  formatRelative,
  formatTimeRange,
  initials,
  shortName,
  splitOffset,
} from './format';
import { NOW } from './testFixtures';

const THU_0830 = new Date('2026-09-24T08:30:00+07:00');
const THU_1530 = new Date('2026-09-24T15:30:00+07:00');

describe('formatDate — English', () => {
  const en = { locale: 'en' } as const;
  it.each([
    ['weekday', 'Thu'],
    ['weekdayDate', 'Thu 24 Sep'],
    ['date', '24 Sep'],
    ['dateYear', '24 Sep 2026'],
    ['fullDate', 'Thursday 24 September'],
    ['bandTitle', 'Thursday 24 September'],
    ['stripDay', 'Thu 24'],
    ['monthYear', 'September 2026'],
    ['time', '3:30 PM'],
  ] as const)('%s → %s', (style, expected) => {
    expect(formatDate(THU_1530, style, en)).toBe(expected);
  });

  it('follows the Buddhist Era setting too, without "BE"', () => {
    const be = { locale: 'en', yearFormat: 'buddhist' } as const;
    expect(formatDate(THU_1530, 'dateYear', be)).toBe('24 Sep 2569');
    expect(formatDate(THU_1530, 'monthYear', be)).toBe('September 2569');
  });

  it('switches to 24-hour when chosen', () => {
    expect(formatDate(THU_0830, 'time', { locale: 'en', timeFormat: '24h' })).toBe('08:30');
  });
});

describe('formatDate — Thai', () => {
  const th = { locale: 'th' } as const;
  it('uses Buddhist Era years by default', () => {
    expect(formatDate(THU_0830, 'dateYear', th)).toBe('24 ก.ย. 2569');
    expect(formatDate(THU_0830, 'monthYear', th)).toBe('กันยายน 2569');
  });

  it('switches to Gregorian years', () => {
    expect(formatDate(THU_0830, 'dateYear', { locale: 'th', yearFormat: 'gregorian' })).toBe(
      '24 ก.ย. 2026',
    );
  });

  it('uses 24-hour time by default, 12-hour when chosen', () => {
    expect(formatDate(THU_0830, 'time', th)).toBe('08:30');
    expect(formatDate(THU_1530, 'time', { locale: 'th', timeFormat: '12h' })).toMatch(/^3:30/);
  });

  it('uses Western digits and Thai names', () => {
    const s = formatDate(THU_0830, 'fullDate', th);
    expect(s).toContain('24');
    expect(s).toContain('กันยายน');
    expect(s).not.toMatch(/[๐-๙]/);
  });

  it('labels strip cells weekday first, then the date', () => {
    expect(formatDate(THU_0830, 'stripDay', th)).toBe('พฤ 24');
  });

  it('keeps the band title short so it fits one line', () => {
    expect(formatDate(THU_0830, 'bandTitle', th)).toBe(formatDate(THU_0830, 'weekdayDate', th));
  });

  it('honors an explicit time zone (server code)', () => {
    expect(formatDate(THU_0830, 'time', { locale: 'th', timeZone: 'UTC' })).toBe('01:30');
  });
});

describe('formatTimeRange', () => {
  it('formats event ranges', () => {
    expect(formatTimeRange(THU_0830, THU_1530, { locale: 'th' })).toBe('08:30–15:30');
    expect(formatTimeRange(THU_0830, THU_1530, { locale: 'en' })).toBe('8:30 AM–3:30 PM');
    const to = (s: string, e: string) => `${s} to ${e}`;
    expect(formatTimeRange(THU_0830, THU_1530, { locale: 'en' }, to)).toBe('8:30 AM to 3:30 PM');
  });
});

describe('dates', () => {
  it('computes local day keys and differences', () => {
    expect(dayKey(NOW)).toBe('2026-09-23');
    // 23:30 UTC on the 23rd is already the 24th in Bangkok.
    expect(dayKey('2026-09-23T23:30:00Z')).toBe('2026-09-24');
    expect(dayDiff('2026-09-24T01:00:00+07:00', NOW)).toBe(1);
    expect(weekdayOf('2026-09-23')).toBe(3);
  });
});

describe('formatRelative and shortName (item detail)', () => {
  const en = { locale: 'en' } as const;
  it('uses the largest whole unit, both directions', () => {
    expect(formatRelative(new Date(NOW.getTime() + 5.5 * 3600_000), NOW, en)).toBe('in 6 hours');
    expect(formatRelative(new Date(NOW.getTime() - 2 * 3600_000), NOW, en)).toBe('2 hours ago');
    expect(formatRelative(new Date(NOW.getTime() - 20 * 60_000), NOW, en)).toBe('20 minutes ago');
    expect(formatRelative(new Date(NOW.getTime() + 3 * 86400_000), NOW, en)).toBe('in 3 days');
    expect(formatRelative(NOW, NOW, en)).toBe('now');
    expect(formatRelative(new Date(NOW.getTime() + 5 * 3600_000), NOW, { locale: 'th' })).toBe(
      'ในอีก 5 ชั่วโมง',
    );
  });

  it('shortens names to first name + initial, but keeps titled names', () => {
    expect(shortName('Mia Rodriguez')).toBe('Mia R.');
    expect(shortName('Ms. Alvarez')).toBe('Ms. Alvarez');
    expect(shortName('Somchai')).toBe('Somchai');
  });
});

describe('initials (avatars)', () => {
  it('uses the first and last word, skipping a title before a full name', () => {
    expect(initials('Alex Kim')).toBe('AK');
    expect(initials('Ms. Wilai Suwan')).toBe('WS');
    expect(initials('Ms. Alvarez')).toBe('MA');
    expect(initials('Nina')).toBe('N');
    expect(initials('')).toBe('');
  });
});

describe('splitOffset (reminder chips)', () => {
  it('uses the largest whole unit', () => {
    expect(splitOffset(15)).toEqual({ unit: 'min', n: 15 });
    expect(splitOffset(180)).toEqual({ unit: 'hour', n: 3 });
    expect(splitOffset(2880)).toEqual({ unit: 'day', n: 2 });
    expect(splitOffset(10080)).toEqual({ unit: 'week', n: 1 });
    expect(splitOffset(90)).toEqual({ unit: 'min', n: 90 });
  });
});
