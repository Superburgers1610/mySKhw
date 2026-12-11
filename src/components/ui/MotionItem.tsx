'use client';

import { type HTMLMotionProps } from 'motion/react';
import * as motion from 'motion/react-m';
import type { ReactNode } from 'react';
import { dur, ease, spring } from '@/lib/motion';
import { AnimatedItem } from '@/components/motion/vendor/AnimatedList';
import { cx } from './cx';

/**
 * A list row that enters, leaves and reflows. Use in `<AnimatePresence mode="popLayout">` in a
 * `relative` list: leaving fades out, siblings slide on spring.soft, new or returning rows fade in
 * from 8px above. `flash` marks a realtime arrival: its background flashes accent-soft once (1.2 s).
 */
export function MotionItem({
  flash,
  children,
  className,
  ...rest
}: Omit<HTMLMotionProps<'li'>, 'children'> & { flash?: boolean; children?: ReactNode }) {
  const flashEl = flash && (
    <span
      aria-hidden
      className="arrive-flash pointer-events-none absolute inset-0 -z-1 bg-accent-soft"
    />
  );
  // A realtime arrival comes in as an animated list item: it scales up and fades in once in view,
  // and its background flashes.
  if (flash)
    return (
      <AnimatedItem
        layout="position"
        exit={{ opacity: 0, transition: { duration: dur.base, ease: ease.in } }}
        className={cx('isolate', className)}
        {...rest}
      >
        {flashEl}
        {children}
      </AnimatedItem>
    );
  return (
    <motion.li
      layout="position"
      initial={{ opacity: 0, y: -8 }}
      animate={{ opacity: 1, y: 0, transition: { duration: dur.base, ease: ease.out } }}
      exit={{ opacity: 0, transition: { duration: dur.base, ease: ease.in } }}
      transition={spring.soft}
      // isolate: the flash sits above the list's background but under the row's content.
      className={cx('isolate', className)}
      {...rest}
    >
      {children}
    </motion.li>
  );
}
