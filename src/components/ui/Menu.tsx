'use client';

import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { MoreIcon } from '@/components/icons';
import { cx } from './cx';

export interface MenuItem {
  label: string;
  onSelect: () => void;
  danger?: boolean;
}

/**
 * A row's "…" menu: a 44px button and a small card of actions. Opens with click or
 * Enter, moves with the arrow keys, closes on Esc, outside click or a choice, and hands focus back.
 */
export function Menu({
  label,
  items,
  className,
}: {
  label: string;
  items: MenuItem[];
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const refs = useRef<(HTMLButtonElement | null)[]>([]);

  useEffect(() => {
    if (!open) return;
    refs.current[0]?.focus();
    const away = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', away);
    return () => document.removeEventListener('pointerdown', away);
  }, [open]);

  const close = () => {
    setOpen(false);
    button.current?.focus();
  };
  const onKey = (e: KeyboardEvent, i: number) => {
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (e.key === 'Escape') {
      e.stopPropagation();
      close();
    } else if (step) {
      e.preventDefault();
      refs.current[(i + step + items.length) % items.length]?.focus();
    }
  };

  if (items.length === 0) return null;
  return (
    <div ref={root} className={cx('relative', className)}>
      <button
        ref={button}
        type="button"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={() => setOpen((o) => !o)}
        className="flex size-11 cursor-pointer items-center justify-center rounded-field text-text-2 aria-expanded:bg-surface-2 active:bg-surface-2"
      >
        <MoreIcon size={18} />
      </button>
      {open && (
        <div
          id={id}
          role="menu"
          aria-label={label}
          className="absolute top-12 right-0 z-(--z-panel) w-58 rounded-row border border-card-border bg-surface p-1.5 shadow-float"
        >
          {items.map((item, i) => (
            <button
              key={item.label}
              ref={(el) => {
                refs.current[i] = el;
              }}
              type="button"
              role="menuitem"
              onKeyDown={(e) => onKey(e, i)}
              onClick={() => {
                close();
                item.onSelect();
              }}
              className={cx(
                'flex h-11 w-full cursor-pointer items-center rounded-check px-3 text-left text-body font-medium hover:bg-surface-2 focus-visible:bg-surface-2',
                item.danger && 'text-danger',
              )}
            >
              {item.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
