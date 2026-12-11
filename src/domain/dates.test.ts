import { describe, expect, it } from 'vitest';
import { sameDay } from './dates';

describe('sameDay', () => {
  it('compares local calendar days, not instants', () => {
    // The server keeps the class date it saw as a date: local midnight.
    expect(
      sameDay(new Date(2026, 10, 20).toISOString(), new Date(2026, 10, 20, 15, 30).toISOString()),
    ).toBe(true);
    expect(
      sameDay(new Date(2026, 10, 20).toISOString(), new Date(2026, 10, 21, 15, 30).toISOString()),
    ).toBe(false);
  });
  it('treats two empty dates as the same, one empty as different', () => {
    expect(sameDay(null, null)).toBe(true);
    expect(sameDay(null, new Date(2026, 10, 20).toISOString())).toBe(false);
  });
});
