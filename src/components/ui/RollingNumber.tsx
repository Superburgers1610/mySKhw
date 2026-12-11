'use client';

import { AnimatePresence } from 'motion/react';
import * as motion from 'motion/react-m';
import { useState } from 'react';
import { spring } from '@/lib/motion';
import { cx } from './cx';

const roll = {
  enter: (dir: number) => ({ y: dir > 0 ? '100%' : '-100%', opacity: 0 }),
  center: { y: 0, opacity: 1 },
  exit: (dir: number) => ({ y: dir > 0 ? '-100%' : '100%', opacity: 0 }),
};

/**
 * A count that rolls to its new value: the old number slides out on y and the new one slides in,
 * up for more and down for less. Reduced motion keeps only the fade.
 */
export function RollingNumber({ value, className }: { value: number; className?: string }) {
  // The direction is derived during render from the previous value (no effect, no ref).
  const [seen, setSeen] = useState({ value, dir: 1 });
  if (seen.value !== value) setSeen({ value, dir: value > seen.value ? 1 : -1 });
  return (
    <span className={cx('relative inline-flex overflow-hidden tabular-nums', className)}>
      <AnimatePresence initial={false} mode="popLayout" custom={seen.dir}>
        <motion.span
          key={value}
          custom={seen.dir}
          variants={roll}
          initial="enter"
          animate="center"
          exit="exit"
          transition={spring.soft}
        >
          {value}
        </motion.span>
      </AnimatePresence>
    </span>
  );
}
