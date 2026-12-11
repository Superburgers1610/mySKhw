import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useRef } from 'react';
import type { ID } from '@/domain/types';

/**
 * The open item in the URL (`?item=<id>`). Opening pushes a history entry, so back closes the drawer.
 * Closing an item opened here goes back; a deep-linked one is replaced instead.
 */
export function useItemParam() {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const openedHere = useRef(false);
  const itemId = params.get('item');

  const href = useCallback(
    (id: ID | null) => {
      const next = new URLSearchParams(params.toString());
      if (id) next.set('item', id);
      else next.delete('item');
      const query = next.toString();
      return query ? `${pathname}?${query}` : pathname;
    },
    [params, pathname],
  );

  const openItem = useCallback(
    (id: ID) => {
      if (itemId) router.replace(href(id), { scroll: false });
      else {
        openedHere.current = true;
        router.push(href(id), { scroll: false });
      }
    },
    [itemId, router, href],
  );

  const closeItem = useCallback(() => {
    if (openedHere.current) {
      openedHere.current = false;
      router.back();
    } else router.replace(href(null), { scroll: false });
  }, [router, href]);

  return { itemId, openItem, closeItem };
}
