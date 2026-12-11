'use client';

import { LazyMotion, MotionConfig } from 'motion/react';
import type { ReactNode } from 'react';
import { useReducedMotion } from '@/hooks/useReducedMotion';

/**
 * Framer Motion config for the app. Reduced motion (OS setting or /dev/motion) makes springs and
 * layout moves instant; fades stay. Not in the root layout, so the front page never loads it. Uses
 * the light `m` elements; features load after first paint and `strict` throws on a full `motion` element.
 */
const features = () => import('./motionFeatures').then((f) => f.default);

export function MotionRoot({ children }: { children: ReactNode }) {
  const reduced = useReducedMotion();
  return (
    <LazyMotion features={features} strict>
      <MotionConfig reducedMotion={reduced ? 'always' : 'user'}>{children}</MotionConfig>
    </LazyMotion>
  );
}
