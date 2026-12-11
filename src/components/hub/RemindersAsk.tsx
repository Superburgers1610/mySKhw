'use client';

import { AnimatePresence } from 'motion/react';
import * as motion from 'motion/react-m';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { CloseIcon } from '@/components/icons';
import { BellToggle } from '@/components/motion/vendor/BellToggle';
import { cx } from '@/components/ui/cx';
import { dur, ease } from '@/lib/motion';
import { subscribePush } from '@/services/push';
import { useAppStore } from '@/store';

/**
 * Shown right after joining a class with reminders off: one row above the filters, "Reminders are
 * off" with the Bell Toggle. Turning it on rings the bell, shows "Reminders on" and the row leaves;
 * the close button just hides it. Session only.
 */
export function RemindersAsk({ className }: { className?: string }) {
  const t = useTranslations('join');
  const tc = useTranslations('common');
  const ask = useAppStore((s) => s.ui.askReminders);
  const dismiss = useAppStore((s) => s.dismissRemindersAsk);
  const update = useAppStore((s) => s.updateSettings);
  const [on, setOn] = useState(false);

  useEffect(() => {
    if (!on) return;
    const id = setTimeout(dismiss, 1200);
    return () => clearTimeout(id);
  }, [on, dismiss]);

  const turnOn = () => {
    setOn(true);
    update({ notifications: { ...useAppStore.getState().settings.notifications, enabled: true } });
    // Save this device for the server's pushes now: an iPhone app rarely restarts to do it later.
    if (typeof Notification !== 'undefined')
      void Notification.requestPermission().then(() => subscribePush());
  };

  return (
    <AnimatePresence initial={false}>
      {ask && (
        <motion.div
          key="ask"
          initial={{ opacity: 0, y: -6 }}
          animate={{ opacity: 1, y: 0, transition: { duration: dur.base, ease: ease.out } }}
          exit={{ opacity: 0, transition: { duration: 0.14, ease: ease.in } }}
          className={cx(
            'flex min-h-14 items-center gap-2 rounded-row border border-card-border bg-surface py-1.5 pl-3.5 shadow-card-sm',
            className,
          )}
        >
          <p className="min-w-0 flex-1 text-small font-medium">{t('remindersAsk')}</p>
          <BellToggle
            pressed={on}
            disabled={on}
            offLabel={t('turnOn')}
            onLabel={t('remindersOn')}
            onChange={(next) => next && turnOn()}
          />
          <button
            type="button"
            aria-label={tc('close')}
            onClick={dismiss}
            className="flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-row text-text-2"
          >
            <CloseIcon size={18} />
          </button>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
