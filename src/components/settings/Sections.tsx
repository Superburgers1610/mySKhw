'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useId, useState, type ReactNode } from 'react';
import { formatDate } from '@/domain/format';
import type { AppLocale } from '@/domain/types';
import { useNow } from '@/hooks/useNow';
import { useSetLocale } from '@/hooks/useSetLocale';
import { ConfirmDialog } from '@/components/item/ConfirmDialog';
import { Button } from '@/components/ui/Button';
import { Checkbox } from '@/components/ui/Checkbox';
import { cx } from '@/components/ui/cx';
import { Switch } from '@/components/ui/Switch';
import { APP_NAME, SUPPORT_EMAIL } from '@/lib/brand';
import { promptInstall, useInstallState } from '@/lib/install';
import type { ThemeSetting } from '@/lib/theme';
import { DARK_THEMES, LIGHT_THEMES, type ThemeId } from '@/lib/themes';
import { serverActions, useAppStore } from '@/store';

// ── Shared pieces ──

export function SettingsCard({
  title,
  sub,
  children,
  className,
}: {
  title?: string;
  sub?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section
      className={cx(
        'mb-4 overflow-hidden rounded-card border border-card-border bg-surface shadow-card',
        className,
      )}
    >
      {(title || sub) && (
        <header className="px-4 pt-3.5 pb-1">
          {title && <h3 className="text-body font-semibold">{title}</h3>}
          {sub && <p className="text-small text-text-2">{sub}</p>}
        </header>
      )}
      {children}
    </section>
  );
}

/** A settings row: label (and a hint) on the left, a control on the right. */
function Row({
  label,
  sub,
  children,
  htmlFor,
}: {
  label: string;
  sub?: string;
  children?: ReactNode;
  htmlFor?: string;
}) {
  const Label = htmlFor ? 'label' : 'span';
  return (
    <div className="flex min-h-15 items-center gap-3 border-line px-4 py-2 not-first:border-t">
      <Label htmlFor={htmlFor} className="flex min-w-0 flex-1 flex-col">
        <span className="text-body font-medium">{label}</span>
        {sub && <span className="text-small text-text-2">{sub}</span>}
      </Label>
      {children}
    </div>
  );
}

/** A switch row, labelled by its text (WCAG: the whole row names the switch). */
export function SwitchRow({
  label,
  sub,
  checked,
  onChange,
}: {
  label: string;
  sub?: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <label className="flex min-h-15 cursor-pointer items-center gap-3 border-line px-4 py-2 not-first:border-t">
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="text-body font-medium">{label}</span>
        {sub && <span className="text-small text-text-2">{sub}</span>}
      </span>
      <Switch checked={checked} onChange={onChange} />
    </label>
  );
}

/** A card of radio rows: a dot on the right marks the choice. */
function RadioCard<T extends string>({
  title,
  value,
  options,
  onChange,
}: {
  title: string;
  value: T;
  options: { value: T; label: string; sub?: string; lang?: string }[];
  onChange: (v: T) => void;
}) {
  return (
    <div className="mb-4">
      <h3 className="mx-0.5 mb-2 text-small font-semibold">{title}</h3>
      <div
        role="radiogroup"
        aria-label={title}
        className="overflow-hidden rounded-card border border-card-border bg-surface shadow-card"
      >
        {options.map((o) => (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={o.value === value}
            onClick={() => onChange(o.value)}
            className="flex min-h-14 w-full cursor-pointer items-center gap-3 border-line px-4 py-2 text-left not-first:border-t"
          >
            <span className="flex min-w-0 flex-1 flex-col">
              <span lang={o.lang} className="text-body font-medium">
                {o.label}
              </span>
              {o.sub && <span className="text-small text-text-2">{o.sub}</span>}
            </span>
            <span
              aria-hidden
              className={cx(
                'flex size-6 shrink-0 items-center justify-center rounded-full border-2',
                o.value === value
                  ? 'border-transparent bg-accent-fill shadow-glow-check'
                  : 'border-control-border',
              )}
            >
              {o.value === value && <span className="size-2.5 rounded-full bg-accent-fg" />}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}

/** Download my data and delete account (mock flows). Shown in Privacy & your data only. */
function DataActions() {
  const t = useTranslations('settings');
  const exportMyData = useAppStore((s) => s.exportMyData);
  const ownsClasses = useAppStore((s) =>
    Object.values(s.classes).some((c) => c.ownerId === s.session.userId && !c.archived),
  );
  const [confirm, setConfirm] = useState(false);
  const download = () => {
    const url = URL.createObjectURL(new Blob([exportMyData()], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = t('data.fileName', { appName: APP_NAME.toLowerCase() });
    a.click();
    URL.revokeObjectURL(url);
  };
  return (
    <SettingsCard title={t('data.title')}>
      <Row label={t('data.download')} sub={t('data.downloadSub')}>
        <Button variant="secondary" onClick={download}>
          {t('data.downloadButton')}
        </Button>
      </Row>
      <Row label={t('data.delete')} sub={t('data.deleteSub')}>
        <Button
          variant="ghost"
          onClick={() => setConfirm(true)}
          className="border border-danger/35 text-danger"
        >
          {t('data.deleteButton')}
        </Button>
      </Row>
      <ConfirmDialog
        open={confirm}
        title={t('data.deleteTitle')}
        body={ownsClasses ? t('data.deleteOwner') : t('data.deleteBody')}
        confirmLabel={t('data.deleteButton')}
        confirmDisabled={ownsClasses}
        onCancel={() => setConfirm(false)}
        onConfirm={() => {
          setConfirm(false);
          void serverActions.deleteAccount();
        }}
      />
    </SettingsCard>
  );
}

// ── Appearance ──

const THEMES: ThemeSetting[] = ['light', 'dark', 'system'];
/** Theme cards shown before "Show all": three rows on phones, two from 640px. */
const SHOWN = 6;

/** A tiny hub in a theme's real colors (a scoped data-palette): the band with its days, a card. */
function Mini({ theme, palette }: { theme: 'light' | 'dark'; palette: ThemeId }) {
  return (
    <span
      data-theme={theme}
      data-palette={palette}
      className="flex h-16 w-full flex-col gap-1 overflow-hidden rounded-check bg-ground"
    >
      <span className="flex h-6 gap-1 bg-band p-1">
        <span className="w-1/4 rounded-[4px] bg-sel-fill" />
        <span className="w-1/4 rounded-[4px] bg-band-control" />
      </span>
      <span className="mx-1.5 h-3 rounded-[4px] bg-surface" />
      <span className="mx-1.5 mt-auto mb-1.5 h-1.5 w-1/3 self-end rounded-[4px] bg-accent-fill" />
    </span>
  );
}

/**
 * One light theme and one dark theme, each from a grid of preview cards; "Show all" opens the rest
 * in place. The chosen one stays visible when the grid is folded.
 */
function ThemeGrid({ mode }: { mode: 'light' | 'dark' }) {
  const t = useTranslations('settings');
  const tn = useTranslations('themes');
  const id = useId();
  const [all, setAll] = useState(false);
  const key = mode === 'light' ? 'lightTheme' : 'darkTheme';
  const value = useAppStore((s) => s.settings[key]);
  const update = useAppStore((s) => s.updateSettings);
  const list: readonly ThemeId[] = mode === 'light' ? LIGHT_THEMES : DARK_THEMES;
  const first = list.slice(0, SHOWN);
  const shown = all ? list : first.includes(value) ? first : [...first.slice(0, -1), value];
  return (
    <div className="mb-5">
      <h3 id={id} className="mx-0.5 mb-2 text-small font-semibold">
        {t(`appearance.${key}`)}
      </h3>
      <div role="radiogroup" aria-labelledby={id} className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {shown.map((palette) => (
          <button
            key={palette}
            type="button"
            role="radio"
            aria-checked={value === palette}
            onClick={() => update({ [key]: palette })}
            className={themeTile(value === palette)}
          >
            <Mini theme={mode} palette={palette} />
            {tn(palette)}
          </button>
        ))}
      </div>
      {list.length > SHOWN && (
        <button
          type="button"
          onClick={() => setAll(!all)}
          className="mt-1 flex h-11 cursor-pointer items-center px-0.5 text-small font-semibold text-accent"
        >
          {all ? t('appearance.showFewer') : t('appearance.showAll', { count: list.length })}
        </button>
      )}
    </div>
  );
}

const themeTile = (on: boolean) =>
  cx(
    'flex cursor-pointer flex-col items-center gap-2 rounded-card border bg-surface p-2 pb-2.5 text-center text-small font-semibold',
    on ? 'border-neon/45 shadow-[var(--glow-focus),var(--shadow-card)]' : 'border-card-border',
  );

export function AppearanceSettings() {
  const t = useTranslations('settings');
  const [sampleDone, setSampleDone] = useState(false);
  const settings = useAppStore((s) => s.settings);
  const update = useAppStore((s) => s.updateSettings);
  return (
    <>
      <h3 className="mx-0.5 mb-2 text-small font-semibold">{t('appearance.theme')}</h3>
      <div
        role="radiogroup"
        aria-label={t('appearance.theme')}
        className="mb-5 grid grid-cols-3 gap-2"
      >
        {THEMES.map((theme) => (
          <button
            key={theme}
            type="button"
            role="radio"
            aria-checked={settings.theme === theme}
            onClick={() => update({ theme })}
            className={themeTile(settings.theme === theme)}
          >
            {theme === 'system' ? (
              <span className="grid w-full grid-cols-2 overflow-hidden rounded-check">
                <Mini theme="light" palette={settings.lightTheme} />
                <Mini theme="dark" palette={settings.darkTheme} />
              </span>
            ) : (
              <Mini
                theme={theme}
                palette={theme === 'light' ? settings.lightTheme : settings.darkTheme}
              />
            )}
            {t(`theme.${theme}`)}
          </button>
        ))}
      </div>
      <ThemeGrid mode="light" />
      <ThemeGrid mode="dark" />
      <SettingsCard>
        <SwitchRow
          label={t('appearance.compact')}
          sub={t('appearance.compactSub')}
          checked={settings.compact}
          onChange={(compact) => update({ compact })}
        />
      </SettingsCard>
      <h3 className="mx-0.5 mb-2 text-small font-semibold">{t('appearance.preview')}</h3>
      {/* A live sample: tick it to see the check-off in the chosen accent and density (local
          state only; nothing is saved). */}
      <div className="flex min-h-14 items-center gap-1 rounded-card border border-card-border bg-surface pr-4 shadow-card compact:min-h-11">
        <Checkbox
          checked={sampleDone}
          onChange={(e) => setSampleDone(e.target.checked)}
          label={t('appearance.sample')}
        />
        <span className="flex flex-col">
          <span
            className={cx(
              'text-body font-medium transition-colors duration-200',
              sampleDone && 'text-text-2 line-through',
            )}
          >
            {t('appearance.sample')}
          </span>
          <span className="flex gap-1.5 text-small">
            <span className="font-medium text-subject-green">{t('appearance.sampleSubject')}</span>
            <span className="font-semibold text-accent">{t('appearance.sampleTime')}</span>
          </span>
        </span>
      </div>
    </>
  );
}

// ── Language ──

export function LanguageSettings() {
  const t = useTranslations('settings');
  const locale = useLocale() as AppLocale;
  const setLocale = useSetLocale();
  const settings = useAppStore((s) => s.settings);
  const update = useAppStore((s) => s.updateSettings);
  const now = useNow();
  const time = settings.timeFormat ?? (locale === 'th' ? '24h' : '12h');
  const year = settings.yearFormat ?? (locale === 'th' ? 'buddhist' : 'gregorian');
  const opts = { locale, yearFormat: year, timeFormat: time } as const;
  const sample = `${formatDate(now, 'dateYear', opts)} · ${formatDate(now, 'time', opts)}`;
  return (
    <>
      <RadioCard
        title={t('language.language')}
        value={locale}
        onChange={setLocale}
        options={[
          { value: 'en', label: t('langNative.en'), lang: 'en' },
          { value: 'th', label: t('langNative.th'), lang: 'th', sub: t('language.thai') },
        ]}
      />
      <RadioCard
        title={t('language.year')}
        value={year}
        onChange={(yearFormat) => update({ yearFormat })}
        options={[
          {
            value: 'buddhist',
            label: t('language.buddhist'),
            sub: String(now.getFullYear() + 543),
          },
          { value: 'gregorian', label: t('language.gregorian'), sub: String(now.getFullYear()) },
        ]}
      />
      <RadioCard
        title={t('language.time')}
        value={time}
        onChange={(timeFormat) => update({ timeFormat })}
        options={[
          {
            value: '12h',
            label: t('time.12h'),
            sub: formatDate(now, 'time', { ...opts, timeFormat: '12h' }),
          },
          {
            value: '24h',
            label: t('time.24h'),
            sub: formatDate(now, 'time', { ...opts, timeFormat: '24h' }),
          },
        ]}
      />
      <div aria-live="polite" className="mb-3 rounded-card bg-accent-soft px-4 py-3.5">
        <p className="text-small text-text-2">{t('language.previewLabel')}</p>
        <p className="text-lead font-semibold">{sample}</p>
      </div>
      <p className="mx-0.5 text-small text-text-2">{t('language.contentNote')}</p>
      <p className="mx-0.5 mt-1 text-small text-text-2">{t('language.yearNote')}</p>
    </>
  );
}

// ── Install, Help, Privacy ──

export function InstallPage() {
  const t = useTranslations('settings.install');
  const state = useInstallState();
  return (
    <SettingsCard title={t('title', { appName: APP_NAME })} sub={t('sub')}>
      <div className="px-4 pt-2 pb-4">
        {state === 'installed' && (
          <p className="text-body text-success">{t('installed', { appName: APP_NAME })}</p>
        )}
        {state === 'prompt' && (
          <Button size="lg" block onClick={() => void promptInstall()}>
            {t('button', { appName: APP_NAME })}
          </Button>
        )}
        {state === 'ios' && (
          <ol className="list-decimal pl-5 text-body text-text-2">
            <li>{t('ios1')}</li>
            <li>{t('ios2')}</li>
            <li>{t('ios3')}</li>
          </ol>
        )}
        {state === 'manual' && <p className="text-body text-text-2">{t('manual')}</p>}
      </div>
    </SettingsCard>
  );
}

const FAQ = ['privacy', 'personal', 'join', 'post', 'heavy'] as const;

export function HelpPage() {
  const t = useTranslations('settings.help');
  return (
    <>
      <ul className="overflow-hidden rounded-card border border-card-border bg-surface shadow-card">
        {FAQ.map((k) => (
          <li key={k} className="border-line not-first:border-t">
            <details className="group">
              <summary className="flex min-h-14 cursor-pointer list-none items-center px-4 py-2 text-body font-medium">
                {t(`${k}Q`)}
              </summary>
              <p className="px-4 pb-4 text-body text-text-2">{t(`${k}A`, { appName: APP_NAME })}</p>
            </details>
          </li>
        ))}
      </ul>
      <p className="mx-0.5 mt-3 text-small text-text-2">
        {t.rich('contact', {
          email: SUPPORT_EMAIL,
          mail: (chunks) => (
            <a href={`mailto:${SUPPORT_EMAIL}`} className="text-accent underline">
              {chunks}
            </a>
          ),
        })}
      </p>
    </>
  );
}

export function PrivacyPage() {
  const t = useTranslations('settings.privacy');
  return (
    <>
      <SettingsCard title={t('title')}>
        <ul className="flex list-disc flex-col gap-2 py-2 pr-4 pb-4 pl-9 text-body text-text-2">
          <li>{t('stored')}</li>
          <li>{t('completions')}</li>
          <li>{t('personal')}</li>
          <li>{t('teachers')}</li>
        </ul>
      </SettingsCard>
      <DataActions />
    </>
  );
}
