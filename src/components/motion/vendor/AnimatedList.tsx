'use client';

/*
 * Animated List, from React Bits (https://reactbits.dev), registry item AnimatedList-TS-TW.
 * Copyright (c) 2026 David Haz. MIT + Commons Clause License Condition v1.0; the full notice is in
 * ./LICENSE.md and must stay with this file.
 *
 * Used for list items that arrive: new realtime items, notices and inline names.
 */

import { type HTMLMotionProps } from 'motion/react';
import * as motion from 'motion/react-m';
import { dur, spring } from '@/lib/motion';

type Tag = 'li' | 'div';

export type AnimatedItemProps<T extends Tag> = Omit<HTMLMotionProps<T>, 'initial' | 'animate'> & {
  as?: T;
  /** Seconds before this item comes in (use staggerDelay(i) from src/lib/motion.ts). */
  delay?: number;
};

const FROM = { scale: 0.94, opacity: 0 };

export function AnimatedItem<T extends Tag = 'li'>({
  as,
  delay = 0,
  transition,
  ...rest
}: AnimatedItemProps<T>) {
  const Component = (as === 'div' ? motion.div : motion.li) as typeof motion.li;
  // whileInView, not useInView + animate: under AnimatePresence initial={false}, the hook's first
  // result can leave the item parked at FROM (invisible).
  return (
    <Component
      initial={FROM}
      whileInView={{
        scale: 1,
        opacity: 1,
        transition: { ...spring.soft, delay, opacity: { duration: dur.base, delay } },
      }}
      viewport={{ once: true, amount: 0.5 }}
      transition={transition ?? spring.soft}
      {...(rest as HTMLMotionProps<'li'>)}
    />
  );
}
