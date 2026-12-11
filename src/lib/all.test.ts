import { describe, expect, it } from 'vitest';
import { all, PAGE } from './all';

const table = (n: number) => Array.from({ length: n }, (_, i) => i);

describe('all', () => {
  it('reads every page past the row cap', async () => {
    const rows = table(PAGE * 2 + 5);
    const calls: number[] = [];
    const got = await all(async (from, to) => {
      calls.push(from);
      return { data: rows.slice(from, to + 1), error: null };
    });
    expect(got).toEqual(rows);
    expect(calls).toEqual([0, PAGE, PAGE * 2]);
  });

  it('stops after one request when under the cap', async () => {
    let calls = 0;
    await all(async () => (calls++, { data: table(3), error: null }));
    expect(calls).toBe(1);
  });

  it('throws on an error', async () => {
    await expect(all(async () => ({ data: null, error: { message: 'no' } }))).rejects.toThrow('no');
  });
});
