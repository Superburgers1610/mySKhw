import { useId, type ComponentProps } from 'react';
import { cx } from './cx';

interface InputProps extends ComponentProps<'input'> {
  invalid?: boolean;
}

/**
 * Text input: 48px, 16px text (no iOS zoom), radius 12. At rest: surface (white on the ground) with
 * a ≥ 3:1 field border; focused: a light blue border and the soft ring.
 */
export function Input({ invalid, className, ...rest }: InputProps) {
  return (
    <input
      aria-invalid={invalid || undefined}
      className={cx(
        'h-12 w-full min-w-0 rounded-field border border-field-border bg-surface px-3.5 text-body text-ink transition-[background-color,border-color,box-shadow] duration-150 placeholder:text-text-2 focus:border-(--field-focus) focus:shadow-field-ring focus:outline-none disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-danger',
        className,
      )}
      {...rest}
    />
  );
}

interface TextFieldProps extends Omit<InputProps, 'id'> {
  label: string;
  hint?: string;
  error?: string;
}

/** Labelled input with an optional hint or error, wired with aria-describedby. */
export function TextField({ label, hint, error, className, ...rest }: TextFieldProps) {
  const id = useId();
  const noteId = `${id}-note`;
  const note = error ?? hint;
  return (
    <div className={cx('flex flex-col gap-1.5', className)}>
      <label htmlFor={id} className="text-small font-medium text-ink">
        {label}
      </label>
      <Input id={id} invalid={!!error} aria-describedby={note ? noteId : undefined} {...rest} />
      {note && (
        <p id={noteId} className={cx('text-small', error ? 'text-danger' : 'text-text-2')}>
          {note}
        </p>
      )}
    </div>
  );
}
