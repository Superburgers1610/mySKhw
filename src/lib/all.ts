/** The Data API returns at most max_rows (1,000) rows per request. */
export const PAGE = 1000;

type Page<T> = PromiseLike<{ data: T[] | null; error: { message: string } | null }>;

/**
 * Every row of a query, a page at a time, since reads past 1,000 rows are silently cut off. `page`
 * builds the query for rows from..to; order it by a unique key so pages don't overlap.
 */
export async function all<T>(page: (from: number, to: number) => Page<T>): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await page(from, from + PAGE - 1);
    if (error) throw new Error(error.message);
    out.push(...(data ?? []));
    if (!data || data.length < PAGE) return out;
  }
}
