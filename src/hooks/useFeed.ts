import { useMemo } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { buildFeedItems } from '@/domain/feed';
import type { FeedItem } from '@/domain/types';
import { useAppStore } from '@/store';
import { selectEntityData } from '@/store/selectors';

/** The signed-in user's feed rows, anonymous counts only (completion privacy). Rebuilt when an entity table changes. */
export function useFeedItems(): FeedItem[] {
  const userId = useAppStore((s) => s.session.userId);
  const data = useAppStore(useShallow(selectEntityData));
  return useMemo(() => (userId ? buildFeedItems(data, userId) : []), [data, userId]);
}
