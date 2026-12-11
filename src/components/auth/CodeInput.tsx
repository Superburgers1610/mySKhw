'use client';

import { useTranslations } from 'next-intl';
import { forwardRef, useId, useState } from 'react';
import { CODE_LENGTH, hasLookAlike, normalizeCode } from '@/domain/classCode';
import { AlertIcon } from '@/components/icons';
import { CodeSlots } from '@/components/motion/vendor/CodeSlots';
import { cx } from '@/components/ui/cx';

export { SWEEP_MS } from '@/components/motion/vendor/CodeSlots';

interface CodeInputProps {
  value: string;
  onChange: (code: string) => void;
  /** Found: glowing cells; notFound: red cells, one shake, and the message. */
  state: 'idle' | 'found' | 'notFound';
  /** Shown instead of the hint when the lookup fails. */
  error?: string;
  disabled?: boolean;
}

/**
 * Class code entry: one real input (paste and autofill work) drawn as six cells in two groups of
 * three. Lowercase, spaces and dashes are cleaned up; look-alikes (O 0 I 1 L) never enter and turn
 * the hint into a warning. A found code sweeps the cells blue (30 ms apart); a wrong one shakes
 * once, 6px. Reduced motion: colors only.
 */
export const CodeInput = forwardRef<HTMLInputElement, CodeInputProps>(function CodeInput(
  { value, onChange, state, error, disabled },
  ref,
) {
  const t = useTranslations('join');
  const id = useId();
  const [focused, setFocused] = useState(false);
  const [lookAlike, setLookAlike] = useState(false);

  return (
    <div className="mt-5">
      <label htmlFor={id} className="relative block">
        <span className="sr-only">{t('codeLabel')}</span>
        <input
          ref={ref}
          id={id}
          value={value}
          disabled={disabled}
          onChange={(e) => {
            setLookAlike(hasLookAlike(e.target.value));
            onChange(normalizeCode(e.target.value));
          }}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          autoCapitalize="characters"
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="go"
          aria-invalid={state === 'notFound' || undefined}
          aria-describedby={`${id}-note`}
          className="absolute inset-0 z-1 w-full cursor-text text-[20px] opacity-0"
        />
        <CodeSlots
          value={value}
          length={CODE_LENGTH}
          focused={focused}
          status={state === 'found' ? 'success' : state === 'notFound' ? 'error' : 'idle'}
        />
      </label>
      <p
        id={`${id}-note`}
        hidden={state === 'found' || (!error && !lookAlike)}
        role={error ? 'alert' : undefined}
        className={cx(
          'mt-2.5 flex gap-2 text-small',
          error ? 'text-band-danger' : lookAlike ? 'text-band-heavy' : 'text-band-text-2',
        )}
      >
        {(error || lookAlike) && <AlertIcon size={16} className="mt-0.5 shrink-0" />}
        {error ?? (lookAlike ? t('lookAlikeWarning') : null)}
      </p>
    </div>
  );
});
