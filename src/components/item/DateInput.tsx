import type { ComponentProps } from 'react';
import { CalendarIcon } from '@/components/icons';
import { cx } from '@/components/ui/cx';
import { useFormat } from '@/hooks/useFormat';

/**
 * A native date picker under the app's own date text. A bare `<input type="date">` prints the date
 * in the browser's language (month first in US English), whatever the app's language and year
 * setting are. Here the native input sits invisible on top (it still takes the tap, focus, keys and
 * `yyyy-MM-dd` value) and the field shows "23 Sep 2026" / "23 ก.ย. 2569".
 */
export function DateInput({
  value,
  className,
  ...rest
}: Omit<ComponentProps<'input'>, 'type' | 'value'> & { value: string }) {
  const { date } = useFormat();
  return (
    <span
      className={cx(
        'relative flex h-12 min-w-0 items-center rounded-field border border-field-border bg-surface px-3 text-body text-ink transition-[border-color,box-shadow] duration-150 focus-within:border-(--field-focus) focus-within:shadow-field-ring',
        className,
      )}
    >
      <span aria-hidden className="min-w-0 flex-1 truncate">
        {value && date(`${value}T12:00:00`, 'dateYear')}
      </span>
      <CalendarIcon size={16} className="shrink-0 text-text-2" />
      <input
        {...rest}
        type="date"
        value={value}
        onClick={(e) => {
          // Desktop browsers open the picker only from the calendar icon, which is hidden here.
          try {
            e.currentTarget.showPicker();
          } catch {
            /* not supported: the focused field still takes typed digits */
          }
        }}
        className="absolute inset-0 h-full w-full cursor-pointer opacity-0 [&::-webkit-calendar-picker-indicator]:hidden"
      />
    </span>
  );
}
