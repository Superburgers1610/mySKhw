'use client';

import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { isCompletedItem, titleOf } from '@/domain/feed';
import { splitOffset } from '@/domain/format';
import type { ItemType } from '@/domain/types';
import { useFeedItems } from '@/hooks/useFeed';
import { CloseIcon, PlusIcon } from '@/components/icons';
import { BellToggle } from '@/components/motion/vendor/BellToggle';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Input } from '@/components/ui/Input';
import { Sheet } from '@/components/ui/Sheet';
import { Switch } from '@/components/ui/Switch';
import { APP_NAME } from '@/lib/brand';
import { sendTestPush, subscribePush } from '@/services/push';
import { USE_SUPABASE } from '@/services/supabase';
import { useAppStore, type Settings } from '@/store';
import { selectMyClasses } from '@/store/selectors';
import { useToasts } from '@/store/toasts';
import { SettingsCard, SwitchRow } from './Sections';

type ReminderType = Exclude<ItemType, 'ANNOUNCEMENT'>;
const TYPES: ReminderType[] = ['HOMEWORK', 'TEST', 'QUIZ', 'PROJECT', 'EVENT'];
/** Presets: 15 min, 1 hour, 3 hours, 1 day, 2 days, 1 week. Up to 3 per type. */
const PRESETS = [15, 60, 180, 1440, 2880, 10080];
const MAX = 3;

/** "3 hours", "2 days". */
function useOffsetLabel() {
  const t = useTranslations('settings.notify');
  return (minutes: number) => {
    const { unit, n } = splitOffset(minutes);
    return t(`units.${unit}`, { count: n });
  };
}

const permission = () =>
  typeof Notification === 'undefined' ? 'unsupported' : Notification.permission;

/**
 * Notifications. With the real backend the switch only says "On" once
 * this device may show notifications; the mock simulates delivery.
 */
export function NotificationSettings() {
  const t = useTranslations('settings.notify');
  const n = useAppStore((s) => s.settings.notifications);
  const update = useAppStore((s) => s.updateSettings);
  const classes = useAppStore(useShallow(selectMyClasses));
  const toast = useToasts((s) => s.push);
  const label = useOffsetLabel();
  const items = useFeedItems();
  const [adding, setAdding] = useState<ReminderType | null>(null);
  const [blocked, setBlocked] = useState(false);
  const set = (patch: Partial<Settings['notifications']>) =>
    update({ notifications: { ...n, ...patch } });
  const setType = (type: ReminderType, patch: Partial<{ on: boolean; offsetsMin: number[] }>) =>
    set({ perType: { ...n.perType, [type]: { ...n.perType[type], ...patch } } });

  // Ask on first enable. Refused, or an iPhone without the app on the Home Screen: stay off.
  const master = async (on: boolean) => {
    if (!on || !USE_SUPABASE) return set({ enabled: on });
    const asked =
      permission() === 'default' ? await Notification.requestPermission() : permission();
    setBlocked(asked === 'denied');
    if (asked !== 'granted') return;
    set({ enabled: true });
    await subscribePush(); // this device, for the server's pushes
  };
  // On for the account (another phone turned it on) but this device can't show them yet.
  const notHere = USE_SUPABASE && n.enabled && permission() !== 'granted';
  const title = t('testTitle', { appName: APP_NAME });
  const test = async () => {
    if (USE_SUPABASE) {
      // A real push, server to device, so it proves the whole path.
      const sent = await sendTestPush().catch(() => null);
      return toast({
        title,
        message: t(sent === null ? 'testFailed' : sent ? 'testSent' : 'testNone'),
      });
    }
    const next = items.find((i) => i.effectiveDue && !isCompletedItem(i));
    toast({ title, message: next ? t('testBody', { title: titleOf(next) }) : t('testEmpty') });
  };

  return (
    <>
      <SettingsCard>
        {/* The master switch is a bell that rings once when turned on. */}
        <div className="flex min-h-15 items-center gap-3 px-4 py-2">
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="text-body font-medium">{t('master')}</span>
            <span className="text-small text-text-2">{t('masterSub')}</span>
          </span>
          <BellToggle
            role="switch"
            label={t('master')}
            pressed={n.enabled}
            offLabel={t('masterOff')}
            onLabel={t('masterOn')}
            onChange={(v) => void master(v)}
          />
        </div>
        {(blocked || notHere) && (
          <div className="flex items-center gap-3 px-4 pb-3">
            <p className="flex-1 text-small text-text-2">
              {permission() === 'unsupported'
                ? t('iosNote', { appName: APP_NAME })
                : t(permission() === 'denied' ? 'blocked' : 'notHere')}
            </p>
            {notHere && permission() === 'default' && (
              <Button variant="card" onClick={() => void master(true)}>
                {t('allowHere')}
              </Button>
            )}
          </div>
        )}
      </SettingsCard>

      <h3 className="mx-0.5 mb-2 text-small font-semibold">{t('before')}</h3>
      {/* Set up ahead if you like; this says nothing goes out yet. */}
      {!n.enabled && <p className="mx-0.5 -mt-1 mb-2 text-small text-text-2">{t('offNote')}</p>}
      <SettingsCard>
        {TYPES.map((type) => {
          const rule = n.perType[type];
          return (
            <div key={type} className="border-line px-4 py-2 not-first:border-t">
              <label className="flex min-h-11 cursor-pointer items-center justify-between gap-3 text-body font-medium">
                {t(`types.${type}`)}
                <Switch checked={rule.on} onChange={(on) => setType(type, { on })} />
              </label>
              {rule.on && (
                <div className="flex flex-wrap gap-x-2 pb-1">
                  {[...rule.offsetsMin]
                    .sort((a, b) => b - a)
                    .map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() =>
                          setType(type, { offsetsMin: rule.offsetsMin.filter((x) => x !== m) })
                        }
                        aria-label={t('removeTime', { time: label(m) })}
                        className="flex h-11 cursor-pointer items-center"
                      >
                        <span className="flex h-8 items-center gap-1 rounded-chip bg-accent-soft px-2.5 text-small font-semibold text-accent">
                          {label(m)}
                          <CloseIcon size={12} strokeWidth={2.2} />
                        </span>
                      </button>
                    ))}
                  {rule.offsetsMin.length < MAX && (
                    <button
                      type="button"
                      onClick={() => setAdding(type)}
                      className="flex h-11 cursor-pointer items-center"
                    >
                      <span className="flex h-8 items-center gap-1 rounded-chip border border-card-border px-2.5 text-small font-semibold text-text-2">
                        <PlusIcon size={12} strokeWidth={2.2} />
                        {t('addTime')}
                      </span>
                    </button>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </SettingsCard>

      <h3 className="mx-0.5 mb-2 text-small font-semibold">{t('more')}</h3>
      <SettingsCard>
        <SwitchRow
          label={t('daily')}
          sub={t('dailySub', { time: n.dailySummary.at })}
          checked={n.dailySummary.on}
          onChange={(on) => set({ dailySummary: { ...n.dailySummary, on } })}
        />
        {n.dailySummary.on && (
          <label className="flex items-center justify-between gap-3 px-4 pb-3 text-small text-text-2">
            {t('dailyAt')}
            <Input
              type="time"
              value={n.dailySummary.at}
              onChange={(e) => set({ dailySummary: { ...n.dailySummary, at: e.target.value } })}
              className="max-w-36"
            />
          </label>
        )}
        <SwitchRow
          label={t('planStarts')}
          sub={t('planStartsSub')}
          checked={n.planStarts ?? true}
          onChange={(on) => set({ planStarts: on })}
        />
        {classes.map((c) => (
          <SwitchRow
            key={c.id}
            label={t('updates', { name: c.name })}
            sub={t('updatesSub')}
            checked={n.classUpdates[c.id] ?? true}
            onChange={(on) => set({ classUpdates: { ...n.classUpdates, [c.id]: on } })}
          />
        ))}
        <SwitchRow
          label={t('quiet')}
          sub={n.quiet ? t('quietSub', { from: n.quiet.from, to: n.quiet.to }) : t('quietOff')}
          checked={!!n.quiet}
          onChange={(on) => set({ quiet: on ? { from: '22:00', to: '07:00' } : undefined })}
        />
        {n.quiet && (
          <div className="flex gap-3 px-4 pb-3">
            <label className="flex flex-1 flex-col gap-1 text-caption text-text-2">
              {t('from')}
              <Input
                type="time"
                value={n.quiet.from}
                onChange={(e) => set({ quiet: { ...n.quiet!, from: e.target.value } })}
              />
            </label>
            <label className="flex flex-1 flex-col gap-1 text-caption text-text-2">
              {t('to')}
              <Input
                type="time"
                value={n.quiet.to}
                onChange={(e) => set({ quiet: { ...n.quiet!, to: e.target.value } })}
              />
            </label>
          </div>
        )}
      </SettingsCard>

      <Button variant="card" size="lg" block onClick={() => void test()}>
        {t('test')}
      </Button>
      <p className="mx-0.5 mt-2 text-small text-text-2">{t('iosNote', { appName: APP_NAME })}</p>

      {adding && (
        <AddTimeSheet
          existing={n.perType[adding].offsetsMin}
          onClose={() => setAdding(null)}
          onAdd={(m) => {
            setType(adding, { offsetsMin: [...n.perType[adding].offsetsMin, m] });
            setAdding(null);
          }}
        />
      )}
    </>
  );
}

/** Add a reminder time: a preset or a custom number of minutes, hours or days. */
function AddTimeSheet({
  existing,
  onClose,
  onAdd,
}: {
  existing: number[];
  onClose: () => void;
  onAdd: (m: number) => void;
}) {
  const t = useTranslations('settings.notify');
  const label = useOffsetLabel();
  const [amount, setAmount] = useState('2');
  const [unit, setUnit] = useState<'min' | 'hour' | 'day'>('hour');
  const custom = Math.round(Number(amount) * { min: 1, hour: 60, day: 1440 }[unit]);
  const valid = Number.isFinite(custom) && custom > 0 && !existing.includes(custom);
  return (
    <Sheet open onClose={onClose} title={t('addTime')}>
      <div className="flex flex-wrap gap-x-2">
        {PRESETS.filter((m) => !existing.includes(m)).map((m) => (
          <Chip key={m} pressed={false} onClick={() => onAdd(m)}>
            {label(m)}
          </Chip>
        ))}
      </div>
      <h3 className="mt-4 mb-2 text-small font-semibold">{t('custom')}</h3>
      <div className="flex gap-2">
        <label className="sr-only" htmlFor="custom-amount">
          {t('amount')}
        </label>
        <Input
          id="custom-amount"
          type="number"
          min={1}
          inputMode="numeric"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          className="w-24"
        />
        <label className="sr-only" htmlFor="custom-unit">
          {t('unit')}
        </label>
        <select
          id="custom-unit"
          value={unit}
          onChange={(e) => setUnit(e.target.value as typeof unit)}
          className="h-12 min-w-0 flex-1 rounded-field border border-field-border bg-surface px-3 text-body"
        >
          <option value="min">{t('unitNames.min')}</option>
          <option value="hour">{t('unitNames.hour')}</option>
          <option value="day">{t('unitNames.day')}</option>
        </select>
        <Button onClick={() => onAdd(custom)} disabled={!valid}>
          {t('add')}
        </Button>
      </div>
    </Sheet>
  );
}
