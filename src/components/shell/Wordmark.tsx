import { useId } from 'react';
import { APP_NAME } from '@/lib/brand';
import { cx } from '@/components/ui/cx';

// The SK mark, in units where the caps are 100 tall on a baseline at y=100:
// the S outlined from IBM Plex Sans Bold; the K drawn, its arm a tick cut free of the stem.
const S_PATH =
  'M37.97 101.72Q24.93 101.72 15.69 97.13Q6.45 92.55 0 85.53L14.33 71.06Q19.34 76.79 25.72 79.66Q32.09 82.52 39.40 82.52Q47.42 82.52 51.29 79.23Q55.16 75.93 55.16 70.49Q55.16 67.76 54.23 65.54Q53.30 63.32 50.79 61.82Q48.28 60.31 43.55 59.74L33.67 58.45Q23.21 57.02 16.40 53.22Q9.60 49.43 6.30 43.19Q3.01 36.96 3.01 28.65Q3.01 19.63 7.52 12.82Q12.03 6.01 20.42 2.15Q28.80-1.72 40.55-1.72Q51.86-1.72 60.46 1.93Q69.06 5.59 75.22 12.32L60.75 26.93Q57.16 22.78 52.08 20.13Q46.99 17.48 39.26 17.48Q31.95 17.48 28.37 20.06Q24.79 22.63 24.79 27.22Q24.79 30.66 26.00 32.81Q27.22 34.96 29.87 36.10Q32.52 37.25 36.68 37.96L46.56 39.54Q56.88 41.12 63.61 44.84Q70.35 48.57 73.64 54.58Q76.94 60.60 76.94 69.20Q76.94 78.80 72.42 86.10Q67.91 93.41 59.17 97.56Q50.43 101.72 37.97 101.72Z';
const TICK = '92.94,63 130.94,101 198.94,-6';

/**
 * The "mySKhw" wordmark: live "my" and "hw" around the inline SK mark (1em of text = 114.6 mark
 * units). The SK is blue and the tick pink off the band (`--logo-*`), text color and logo pink on it.
 * The name comes from APP_NAME, so it's typed only in brand.ts.
 */
export function Wordmark({ onBand, className }: { onBand?: boolean; className?: string }) {
  const id = useId().replace(/[^\w-]/g, '');
  return (
    <span
      className={cx(
        'inline-flex shrink-0 items-baseline font-semibold tracking-[-0.01em] whitespace-nowrap',
        className,
      )}
    >
      <span className="sr-only">{APP_NAME}</span>
      <span aria-hidden>{APP_NAME.slice(0, 2)}</span>
      {/* The mark's foot (the tick's point) dips 7 units under the baseline: `top` sets it back. */}
      <svg
        aria-hidden
        viewBox="-1 -2.72 210.94 109.72"
        className={cx(
          'relative top-[0.061em] mr-[0.022em] ml-[0.069em] h-[0.957em] w-[1.84em] shrink-0',
          onBand ? 'fill-current' : 'fill-(--logo-sk)',
        )}
      >
        <defs>
          <clipPath id={`${id}c`}>
            <rect x="57" y="0" width="200" height="106" />
          </clipPath>
          <clipPath id={`${id}l`}>
            <rect x="57" y="0" width="200" height="100" />
          </clipPath>
          <mask id={`${id}m`} maskUnits="userSpaceOnUse" x="-10" y="-10" width="250" height="130">
            <rect x="-10" y="-10" width="250" height="130" fill="#fff" />
            <polyline points={TICK} fill="none" stroke="#000" strokeWidth="34" />
          </mask>
        </defs>
        <path d={S_PATH} />
        <g mask={`url(#${id}m)`}>
          <rect x="116.94" y="0" width="22" height="100" />
          <line
            clipPath={`url(#${id}l)`}
            x1="160.94"
            y1="52"
            x2="200.94"
            y2="112"
            strokeWidth="23"
            className={onBand ? 'stroke-current' : 'stroke-(--logo-sk)'}
          />
        </g>
        <polyline
          clipPath={`url(#${id}c)`}
          points={TICK}
          fill="none"
          strokeWidth="22"
          className={onBand ? 'stroke-pink-logo' : 'stroke-(--logo-tick)'}
        />
      </svg>
      <span aria-hidden>{APP_NAME.slice(4)}</span>
    </span>
  );
}
