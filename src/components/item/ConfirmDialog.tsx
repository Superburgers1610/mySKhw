'use client';

import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { Button } from '@/components/ui/Button';
import { Sheet } from '@/components/ui/Sheet';

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  body: string;
  confirmLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
  /** Extra content under the body, such as a typed confirmation (archive class). */
  children?: ReactNode;
  confirmDisabled?: boolean;
  /** A primary (not destructive) confirmation, such as approving a request. */
  tone?: 'danger' | 'primary';
}

/** A destructive confirmation (delete, discard): danger action + Cancel. */
export function ConfirmDialog({
  open,
  title,
  body,
  confirmLabel,
  onConfirm,
  onCancel,
  children,
  confirmDisabled,
  tone = 'danger',
}: ConfirmDialogProps) {
  const t = useTranslations('common');
  return (
    <Sheet
      open={open}
      onClose={onCancel}
      title={title}
      footer={
        <div className="flex gap-2">
          <Button variant="secondary" size="lg" className="flex-1" onClick={onCancel}>
            {t('cancel')}
          </Button>
          <Button
            variant={tone}
            size="lg"
            className="flex-1"
            onClick={onConfirm}
            disabled={confirmDisabled}
          >
            {confirmLabel}
          </Button>
        </div>
      }
    >
      <p className="text-body text-text-2">{body}</p>
      {children}
    </Sheet>
  );
}
