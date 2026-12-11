import type { ButtonHTMLAttributes } from 'react';
import { cx } from './cx';

interface SwitchProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'onChange'> {
  checked: boolean;
  onChange: (checked: boolean) => void;
}

/**
 * Switch: 52×32 visual inside a 44px-tall hit area. Off = surface-2 with a ≥ 3:1
 * border; on = the accent fill + a small glow; 24px white thumb. Needs a name: `aria-label`,
 * `aria-labelledby`, or a wrapping <label>.
 */
export function Switch({ checked, onChange, className, disabled, ...rest }: SwitchProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cx(
        'group flex h-11 w-13 shrink-0 cursor-pointer items-center disabled:cursor-not-allowed disabled:opacity-50',
        className,
      )}
      {...rest}
    >
      <span
        aria-hidden
        className={cx(
          'relative flex h-8 w-13 items-center rounded-full border transition-colors duration-150',
          checked
            ? 'border-transparent bg-accent-fill shadow-glow-check'
            : 'border-(--switch-border) bg-surface-2',
        )}
      >
        <span
          className={cx(
            'absolute left-[3px] size-6 rounded-full bg-accent-fg shadow-card-sm transition-transform duration-150 ease-out',
            checked ? 'translate-x-5' : 'translate-x-0',
          )}
        />
      </span>
    </button>
  );
}
