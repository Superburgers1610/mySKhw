'use client';

import { useTranslations } from 'next-intl';
import type { CSSProperties } from 'react';
import { isCompletedItem, titleOf } from '@/domain/feed';
import { clockOf, minutes } from '@/domain/schedule';
import { useCan } from '@/hooks/useRole';
import { useToggleItem } from '@/hooks/useToggleItem';
import { useDueText } from '@/components/item/useDueText';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Sheet } from '@/components/ui/Sheet';
import { useAppStore } from '@/store';
import { useToasts } from '@/store/toasts';
import type { Planned } from './Timeline';
import { useDuration } from './useDuration';

/** Every 15 minutes up to 4 hours. */
const LENGTHS = Array.from({ length: 16 }, (_, i) => (i + 1) * 15);

/**
 * A planned block's details, and the keyboard's way to do what dragging does: when it starts, how
 * long it is, check the work off, open it, or take it off the plan.
 */
export function PlanSheet({
  planned,
  now,
  open,
  onClose,
  onOpenItem,
}: {
  planned: Planned;
  now: Date;
  open: boolean;
  onClose: () => void;
  onOpenItem: () => void;
}) {
  const t = useTranslations('planner');
  const ti = useTranslations('item');
  const tt = useTranslations('types');
  const duration = useDuration();
  const updatePlan = useAppStore((s) => s.updatePlan);
  const removePlan = useAppStore((s) => s.removePlan);
  const toast = useToasts((s) => s.push);
  const toggle = useToggleItem();
  const { block, item } = planned;
  const due = useDueText()(item.effectiveDue, item.allDay, now, true);
  const done = isCompletedItem(item);
  const canComplete =
    useCan('item.complete', item.kind === 'class' ? item.assignment.classId : null) ||
    item.kind === 'personal';
  const subject = item.kind === 'class' ? item.subject : null;
  const lengths = LENGTHS.includes(block.minutes)
    ? LENGTHS
    : [...LENGTHS, block.minutes].sort((a, b) => a - b);

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={titleOf(item)}
      footer={
        canComplete ? (
          <Button
            size="lg"
            block
            variant={done ? 'secondary' : 'primary'}
            onClick={() => toggle(item)}
          >
            {done ? ti('checkedOff') : ti('checkOff')}
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-5">
        <p
          className="text-small text-text-2"
          style={
            subject
              ? ({ '--subject': `var(--subject-${subject.color})` } as CSSProperties)
              : undefined
          }
        >
          <span className={subject ? 'font-medium text-(--subject)' : undefined}>
            {subject?.name ?? tt('PERSONAL')}
          </span>
          {due && (
            <>
              <span aria-hidden className="mx-1.5">
                ·
              </span>
              {t('due', { due })}
            </>
          )}
        </p>
        <div className="grid grid-cols-2 gap-3">
          <label className="flex min-w-0 flex-col gap-1.5 text-small font-medium">
            {t('start')}
            <Input
              type="time"
              step={900}
              value={clockOf(block.start)}
              onChange={(e) =>
                e.target.value && updatePlan(block.id, { start: minutes(e.target.value) })
              }
            />
          </label>
          <label className="flex min-w-0 flex-col gap-1.5 text-small font-medium">
            {t('length')}
            <select
              value={block.minutes}
              onChange={(e) => updatePlan(block.id, { minutes: Number(e.target.value) })}
              className="h-12 w-full min-w-0 rounded-field border border-field-border bg-surface px-3 text-body font-normal"
            >
              {lengths.map((m) => (
                <option key={m} value={m}>
                  {duration(m)}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="card" onClick={onOpenItem}>
            {t('openItem')}
          </Button>
          <Button
            variant="danger"
            onClick={() => {
              const undo = removePlan(block.id);
              onClose();
              if (undo) toast({ message: t('removed'), undo });
            }}
          >
            {t('remove')}
          </Button>
        </div>
      </div>
    </Sheet>
  );
}
