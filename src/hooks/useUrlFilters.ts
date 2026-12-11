import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useMemo } from 'react';
import { parseFilters, writeFilters, type FeedFilters } from '@/domain/filter';

/** Hub filters kept in the URL, so views are shareable and survive a refresh. */
export function useUrlFilters() {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const filters = useMemo(() => parseFilters(new URLSearchParams(params.toString())), [params]);
  const setFilters = useCallback(
    (patch: Partial<FeedFilters>) => {
      const next = writeFilters(new URLSearchParams(params.toString()), { ...filters, ...patch });
      const query = next.toString();
      router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
    },
    [params, filters, router, pathname],
  );
  return { filters, setFilters };
}
