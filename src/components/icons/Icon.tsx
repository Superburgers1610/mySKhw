import type { ReactNode, SVGProps } from 'react';

export interface IconProps extends Omit<SVGProps<SVGSVGElement>, 'children'> {
  /** Rendered width and height in px. */
  size?: number;
  /** Stroke width on the 24px grid; 1.6 by default. */
  strokeWidth?: number;
}

export type IconComponent = (props: IconProps) => ReactNode;

/**
 * Base for the custom icon set: 24px grid, 1.6 stroke, round caps and joins,
 * `currentColor`, decorative (`aria-hidden`) unless a caller passes an accessible name.
 */
export function createIcon(name: string, paths: ReactNode): IconComponent {
  function Icon({ size = 20, strokeWidth = 1.6, ...rest }: IconProps) {
    const labelled = rest['aria-label'] !== undefined || rest['aria-labelledby'] !== undefined;
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden={labelled ? undefined : true}
        role={labelled ? 'img' : undefined}
        focusable="false"
        {...rest}
      >
        {paths}
      </svg>
    );
  }
  Icon.displayName = `Icon${name}`;
  return Icon;
}
