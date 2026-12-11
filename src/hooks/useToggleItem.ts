import { useTranslations } from 'next-intl';
import { isCompletedItem, titleOf } from '@/domain/feed';
import type { FeedItem } from '@/domain/types';
import { useAppStore } from '@/store';
import { useToasts } from '@/store/toasts';

/** Check off or un-check a row, with a "Checked off" toast and its Undo. Used outside the hub. */
export function useToggleItem() {
  const t = useTranslations('toast');
  const toggleComplete = useAppStore((s) => s.toggleComplete);
  const togglePersonal = useAppStore((s) => s.togglePersonalTask);
  const toast = useToasts((s) => s.push);
  return (item: FeedItem) => {
    const becomingDone = !isCompletedItem(item);
    const undo =
      item.kind === 'class' ? toggleComplete(item.assignment.id) : togglePersonal(item.task.id);
    if (!undo) return;
    toast(
      becomingDone
        ? {
            message: t('checkedOff'),
            srMessage: t('checkedOffSr', { title: titleOf(item) }),
            undo,
          }
        : { message: t('unchecked'), undo },
    );
  };
}
