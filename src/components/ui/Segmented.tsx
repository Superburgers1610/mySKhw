'use client';

import { RubberSegment } from '@/components/motion/vendor/RubberSegment';

export interface SegmentOption<T extends string> {
  value: T;
  label: string;
}

interface SegmentedProps<T extends string> {
  options: readonly SegmentOption<T>[];
  value: T;
  onChange: (value: T) => void;
  /** Accessible name of the group. */
  label: string;
  /** surface = light track, white selected segment; band = glass track, accent-fill selected. */
  variant?: 'surface' | 'band';
  className?: string;
}

/**
 * Segmented control as a radio group: arrow keys move the selection, one tab stop. 44px tall, 3px
 * track padding. The selected pill is RubberSegment: it stretches toward the new segment and lands
 * on a spring; it can also be dragged or flicked.
 */
export function Segmented<T extends string>({ options, onChange, ...rest }: SegmentedProps<T>) {
  return <RubberSegment items={options} onChange={(v) => onChange(v as T)} {...rest} />;
}
