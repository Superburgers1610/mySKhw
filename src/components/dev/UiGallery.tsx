'use client';

import { useTranslations } from 'next-intl';
import { useState, type CSSProperties, type ReactNode } from 'react';
import * as Icons from '@/components/icons';
import { BigTaskTag, CountBadge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Checkbox } from '@/components/ui/Checkbox';
import { Chip } from '@/components/ui/Chip';
import { IconButton } from '@/components/ui/IconButton';
import { TextField } from '@/components/ui/Input';
import { ProgressBar } from '@/components/ui/ProgressBar';
import { Segmented } from '@/components/ui/Segmented';
import { Sheet } from '@/components/ui/Sheet';
import { Switch } from '@/components/ui/Switch';
import { ToastCard } from '@/components/ui/Toast';
import type { SubjectColor } from '@/domain/types';
import { DARK_THEMES, DEFAULT_DARK, DEFAULT_LIGHT, LIGHT_THEMES, type ThemeId } from '@/lib/themes';
const SUBJECTS: [SubjectColor, string][] = [
  ['blue', 'Math'],
  ['teal', 'Physics'],
  ['green', 'Biology'],
  ['ochre', 'Chemistry'],
  ['rust', 'History'],
  ['wine', 'English'],
  ['violet', 'Thai'],
  ['olive', 'Geography'],
  ['pine', 'Social'],
  ['plum', 'Music'],
  ['neutral', 'PE'],
];
const ICONS = Object.entries(Icons).filter((entry): entry is [string, Icons.IconComponent] =>
  /^[A-Z]\w*Icon$/.test(entry[0]),
);

/**
 * /dev/ui: every UI primitive, in a light theme and a dark theme side by side. Each panel is a
 * scoped `data-theme` / `data-palette` wrapper; the tokens recompute there (globals.css).
 */
export function UiGallery() {
  const t = useTranslations('devUi');
  const tn = useTranslations('themes');
  const [palette, setPalette] = useState<Record<'light' | 'dark', ThemeId>>({
    light: DEFAULT_LIGHT,
    dark: DEFAULT_DARK,
  });
  return (
    <main className="mx-auto max-w-[1200px] px-4 py-6">
      <h1 className="text-h2 font-semibold">{t('title')}</h1>
      <p className="mt-1 text-body text-text-2">{t('intro')}</p>
      <div className="mt-4 flex flex-wrap gap-3">
        {(['light', 'dark'] as const).map((mode) => (
          <select
            key={mode}
            aria-label={t(`${mode}Theme`)}
            value={palette[mode]}
            onChange={(e) => setPalette((p) => ({ ...p, [mode]: e.target.value as ThemeId }))}
            className="h-12 rounded-field border border-field-border bg-surface px-3 text-body"
          >
            {(mode === 'light' ? LIGHT_THEMES : DARK_THEMES).map((id) => (
              <option key={id} value={id}>
                {tn(id)}
              </option>
            ))}
          </select>
        ))}
      </div>
      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        {(['light', 'dark'] as const).map((theme) => (
          <section
            key={theme}
            data-theme={theme}
            data-palette={palette[theme]}
            aria-label={t(theme)}
            className="rounded-panel bg-ground p-4 text-ink"
          >
            <h2 className="mb-3 text-lead font-semibold">{t(theme)}</h2>
            <Panel />
          </section>
        ))}
      </div>
    </main>
  );
}

function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="mt-5 first:mt-0">
      <h3 className="mb-2 text-small font-semibold text-text-2">{title}</h3>
      {children}
    </div>
  );
}

function Panel() {
  const t = useTranslations('devUi');
  const [checked, setChecked] = useState(true);
  const [unchecked, setUnchecked] = useState(false);
  const [labelled, setLabelled] = useState(false);
  const [on, setOn] = useState(true);
  const [off, setOff] = useState(false);
  const [view, setView] = useState<'month' | 'timetable'>('month');
  const [bandView, setBandView] = useState<'week' | 'month'>('week');
  const [chips, setChips] = useState<string[]>(['selected']);
  const [sheet, setSheet] = useState(false);
  const toggle = (id: string) =>
    setChips((c) => (c.includes(id) ? c.filter((x) => x !== id) : [...c, id]));

  return (
    <>
      <Block title={t('band')}>
        <div className="rounded-panel bg-band p-4 text-band-ink">
          <div className="flex items-center gap-2">
            <div className="min-w-0 flex-1">
              <p className="truncate text-h3 font-medium">{t('bandTitle')}</p>
              <p className="truncate text-small text-band-text-2">{t('bandSub')}</p>
            </div>
            <IconButton tone="band" label={t('search')} icon={<Icons.SearchIcon size={18} />} />
          </div>
          <div className="mt-3 grid grid-cols-3 divide-x divide-band-line text-center">
            <div className="flex flex-col items-center py-1">
              <span className="flex items-center gap-1 text-caption text-band-text-2">
                <span aria-hidden className="size-1.5 rounded-full bg-pink-dot shadow-today" />
                {t('today')}
              </span>
              <span className="text-numeral font-light">{3}</span>
            </div>
            <div className="mx-1 flex flex-col items-center rounded-field bg-accent-fill py-1 text-accent-fg shadow-glow-selected">
              <span className="text-caption">{t('week')}</span>
              <span className="text-numeral font-medium">{2}</span>
            </div>
            <div className="flex flex-col items-center py-1 text-band-heavy">
              <span className="text-caption">{t('heavy')}</span>
              <span className="text-numeral font-light">{5}</span>
            </div>
          </div>
          <Segmented
            className="mt-3"
            variant="band"
            label={t('viewLabel')}
            value={bandView}
            onChange={setBandView}
            options={[
              { value: 'week', label: t('week') },
              { value: 'month', label: t('month') },
            ]}
          />
        </div>
      </Block>

      <Block title={t('buttons')}>
        <div className="flex flex-wrap gap-2">
          <Button>{t('primary')}</Button>
          <Button variant="secondary">{t('secondary')}</Button>
          <Button variant="danger">{t('danger')}</Button>
          <Button variant="ghost">{t('ghost')}</Button>
          <Button disabled>{t('disabled')}</Button>
        </div>
        <Button size="lg" block className="mt-2">
          {t('large')}
        </Button>
      </Block>

      <Block title={t('iconButtons')}>
        <div className="flex gap-2">
          <IconButton label={t('search')} icon={<Icons.SearchIcon size={18} />} />
          <IconButton label={t('filters')} icon={<Icons.FilterIcon size={18} />} badge={2} />
          <IconButton tone="plain" label={t('secondary')} icon={<Icons.CloseIcon size={18} />} />
        </div>
      </Block>

      <Block title={t('chips')}>
        <div className="flex flex-wrap gap-x-2">
          <Chip pressed={chips.includes('all')} onClick={() => toggle('all')}>
            {t('chipAll')}
          </Chip>
          <Chip pressed={chips.includes('selected')} onClick={() => toggle('selected')}>
            {t('chipSelected')}
          </Chip>
          <Chip pressed={chips.includes('math')} onClick={() => toggle('math')}>
            {SUBJECTS[0]![1]}
          </Chip>
          <Chip pressed={false} disabled>
            {t('disabled')}
          </Chip>
        </div>
      </Block>

      <Block title={t('checkbox')}>
        <Card padded={false} className="divide-y divide-line">
          <div className="flex min-h-14 items-center gap-1 pr-3">
            <Checkbox
              checked={unchecked}
              onChange={(e) => setUnchecked(e.target.checked)}
              label={t('checkUnchecked')}
            />
            <div className="min-w-0 flex-1">
              <p className="text-body font-medium">{t('checkUnchecked')}</p>
              <p className="flex items-center gap-1.5 text-small text-text-2">
                <span className="font-medium text-subject-blue">{SUBJECTS[0]![1]}</span>
                <span aria-hidden>·</span>
                <span className="font-semibold text-accent">{t('dueSoonTime')}</span>
                <span aria-hidden className="size-1.5 rounded-full bg-neon" />
              </p>
            </div>
            <BigTaskTag>{t('bigTask')}</BigTaskTag>
          </div>
          <div className="flex min-h-14 items-center gap-1 pr-3">
            <Checkbox
              checked={checked}
              onChange={(e) => setChecked(e.target.checked)}
              label={t('checkChecked')}
            />
            <p className="text-body text-text-2">{t('checkChecked')}</p>
          </div>
        </Card>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <Checkbox checked={labelled} onChange={(e) => setLabelled(e.target.checked)}>
            {t('checkLabel')}
          </Checkbox>
          <Checkbox checked disabled label={t('disabled')} />
        </div>
      </Block>

      <Block title={t('switch')}>
        <div className="flex flex-wrap items-center gap-4">
          <Switch checked={off} onChange={setOff} aria-label={t('switchOff')} />
          <Switch checked={on} onChange={setOn} aria-label={t('switchOn')} />
          <Switch checked={false} onChange={() => {}} disabled aria-label={t('disabled')} />
        </div>
      </Block>

      <Block title={t('segmented')}>
        <Segmented
          label={t('viewLabel')}
          value={view}
          onChange={setView}
          options={[
            { value: 'month', label: t('month') },
            { value: 'timetable', label: t('timetable') },
          ]}
        />
      </Block>

      <Block title={t('inputs')}>
        <Card className="flex flex-col gap-3">
          <TextField
            label={t('inputLabel')}
            placeholder={t('inputPlaceholder')}
            hint={t('inputHint')}
          />
          <TextField label={t('inputLabel')} error={t('inputError')} defaultValue="" />
          <TextField label={t('inputDisabled')} disabled defaultValue={t('inputDisabled')} />
        </Card>
      </Block>

      <Block title={t('badges')}>
        <div className="flex flex-wrap items-center gap-2">
          <CountBadge tone="today">{4}</CountBadge>
          <CountBadge tone="overdue">{2}</CountBadge>
          <CountBadge>{7}</CountBadge>
          <BigTaskTag>{t('bigTask')}</BigTaskTag>
        </div>
      </Block>

      <Block title={t('card')}>
        <Card>
          <p className="text-body">{t('cardText')}</p>
          <ProgressBar
            className="mt-3"
            value={12 / 28}
            label={t('progressLabel', { done: 12, total: 28, pct: 43 })}
          />
          <p className="mt-1 text-small text-text-2">
            {t('progressLabel', { done: 12, total: 28, pct: 43 })}
          </p>
          <ProgressBar
            className="mt-3"
            size="sm"
            value={9 / 28}
            label={t('overdueLabel', { done: 9, total: 28 })}
          />
        </Card>
      </Block>

      <Block title={t('toast')}>
        <ToastCard>
          <p className="min-w-0 flex-1 py-2">{t('toastText')}</p>
          <button type="button" className="h-11 cursor-pointer rounded-full px-4 font-semibold">
            {t('secondary')}
          </button>
        </ToastCard>
      </Block>

      <Block title={t('sheet')}>
        <Button variant="secondary" onClick={() => setSheet(true)}>
          {t('openSheet')}
        </Button>
        <Sheet
          open={sheet}
          onClose={() => setSheet(false)}
          title={t('sheetTitle')}
          footer={
            <Button size="lg" block onClick={() => setSheet(false)}>
              {t('primary')}
            </Button>
          }
        >
          <p className="text-body text-text-2">{t('sheetBody')}</p>
          <TextField className="mt-4" label={t('inputLabel')} placeholder={t('inputPlaceholder')} />
        </Sheet>
      </Block>

      <Block title={t('subjects')}>
        <Card className="flex flex-wrap gap-x-4 gap-y-1">
          {SUBJECTS.map(([color, name]) => (
            <span
              key={color}
              className="text-small font-medium text-(--subject)"
              style={{ '--subject': `var(--subject-${color})` } as CSSProperties}
            >
              {name}
            </span>
          ))}
        </Card>
      </Block>

      <Block title={t('icons')}>
        <Card className="grid grid-cols-6 gap-3 text-ink sm:grid-cols-8">
          {ICONS.map(([name, Icon]) => (
            <span key={name} title={name} className="flex h-8 items-center justify-center">
              <Icon size={22} />
            </span>
          ))}
        </Card>
      </Block>
    </>
  );
}
