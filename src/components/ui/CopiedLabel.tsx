'use client';

import * as motion from 'motion/react-m';
import { CheckIcon } from '@/components/icons';
import { spring } from '@/lib/motion';

/**
 * A copy button's label: after copying it reads "Copied" behind a check that pops in on
 * spring.springy. Announced politely; reduced motion shows it still.
 */
export function CopiedLabel({
  copied,
  idle,
  done,
}: {
  copied: boolean;
  idle: string;
  done: string;
}) {
  return (
    <span aria-live="polite" className="inline-flex items-center gap-1.5">
      {copied && (
        <motion.span
          aria-hidden
          className="inline-flex"
          initial={{ scale: 0.3, rotate: -30, opacity: 0 }}
          animate={{ scale: 1, rotate: 0, opacity: 1 }}
          transition={spring.springy}
        >
          <CheckIcon size={16} strokeWidth={2.4} />
        </motion.span>
      )}
      {copied ? done : idle}
    </span>
  );
}
