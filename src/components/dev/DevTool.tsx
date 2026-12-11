'use client';

// Dev Tool: opened from the band's wrench or Shift+D, dev builds only
// (NEXT_PUBLIC_DEV_TOOLS=true). Every simulated change goes through the realtime service.
import { useLocale, useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useEffect, useId, useState, type ReactNode } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { LOCALES } from '@/domain/locale';
import type { ClassRole } from '@/domain/permissions';
import type { AppLocale } from '@/domain/types';
import { DEFAULT_THRESHOLDS, type Thresholds } from '@/domain/workload';
import { useFormat } from '@/hooks/useFormat';
import { useNow } from '@/hooks/useNow';
import { CloseIcon, WrenchIcon } from '@/components/icons';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Input } from '@/components/ui/Input';
import { Segmented } from '@/components/ui/Segmented';
import { Sheet } from '@/components/ui/Sheet';
import { Switch } from '@/components/ui/Switch';
import { LOCALE_COOKIE, PSEUDO_COOKIE } from '@/lib/brand';
import { writeLangCookie } from '@/lib/locale';
import type { ThemeSetting } from '@/lib/theme';
import { useAppStore, type SimulatedEvent } from '@/store';
import { roleInClass } from '@/store/selectors';
import { DEMO_ACCOUNTS, MAIN_CLASS_ID } from '@/store/demo';
import { useToasts } from '@/store/toasts';

export const DEV_TOOLS = process.env.NEXT_PUBLIC_DEV_TOOLS === 'true';

const ROLES: ClassRole[] = ['STUDENT', 'STUDENT_MANAGER', 'CO_TEACHER', 'OWNER'];
const THEMES: ThemeSetting[] = ['light', 'dark', 'system'];
const EVENTS: SimulatedEvent[] = ['peerCheck', 'peerUncheck', 'newItem', 'dueChange', 'delete'];
const ROUTES = [
  '/dashboard',
  '/dashboard/schedule',
  '/dashboard/timetable',
  '/dashboard/class',
  '/settings',
  '/login',
  '/join',
  '/onboarding',
  '/dev/ui',
];
const HOUR_MS = 3_600_000;

/** The class the simulator acts in: the one in view, else the demo's main class. */
const useSimClass = () => useAppStore((s) => s.ui.activeClassId ?? MAIN_CLASS_ID);

/** The wrench in the band's title row (never a floating button). */
export function DevToolButton() {
  const t = useTranslations('dev.tool');
  const open = useAppStore((s) => s.setDevToolOpen);
  if (!DEV_TOOLS) return null;
  return (
    <button
      type="button"
      onClick={() => open(true)}
      aria-label={t('open')}
      aria-keyshortcuts="Shift+D"
      className="-mr-2 flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-full text-band-text-2 active:bg-band-control"
    >
      <WrenchIcon size={20} />
    </button>
  );
}

/** "Viewing as Manager ×" while the role simulator is on; × goes back to the real role. */
export function ViewingAsChip() {
  const t = useTranslations('dev.tool');
  const classId = useSimClass();
  const role = useAppStore((s) => s.dev.roleOverride[classId]);
  const setRole = useAppStore((s) => s.setRoleOverride);
  if (!DEV_TOOLS || !role) return null;
  const name = t(`roles.${role}`);
  return (
    <button
      type="button"
      onClick={() => setRole(classId, null)}
      aria-label={t('stopViewing', { role: name })}
      // Shrinks (truncating) before anything overflows a crowded band row (Schedule on phones).
      className="flex h-11 min-w-0 cursor-pointer items-center"
    >
      <span className="flex h-8 min-w-0 items-center gap-1.5 rounded-chip border border-band-control-border bg-band-control pr-2 pl-3 text-caption font-medium text-band-ink">
        <span className="truncate">{t('viewingAs', { role: name })}</span>
        <CloseIcon size={14} strokeWidth={2} className="shrink-0" />
      </span>
    </button>
  );
}

/** The panel itself, mounted once in the app shell. */
export function DevTool() {
  const t = useTranslations('dev.tool');
  const openState = useAppStore((s) => s.ui.devToolOpen);
  const setOpen = useAppStore((s) => s.setDevToolOpen);

  useEffect(() => {
    if (!DEV_TOOLS) return;
    const onKey = (e: KeyboardEvent) => {
      const typing = e.target instanceof HTMLElement && e.target.closest('input, textarea, select');
      if (e.shiftKey && e.key.toLowerCase() === 'd' && !typing && !e.metaKey && !e.ctrlKey) {
        e.preventDefault();
        setOpen(!useAppStore.getState().ui.devToolOpen);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [setOpen]);

  if (!DEV_TOOLS) return null;
  return (
    <>
      <Autoplay />
      {openState && (
        <Sheet open onClose={() => setOpen(false)} title={t('title')} size="dev">
          <Panel />
        </Sheet>
      )}
    </>
  );
}

/** Emits a random simulated event every N seconds while Auto-play is on. */
function Autoplay() {
  const { on, everySec } = useAppStore(useShallow((s) => s.dev.autoplay));
  const run = useSimulate();
  useEffect(() => {
    if (!on) return;
    const id = setInterval(
      () => run(EVENTS[Math.floor(Math.random() * EVENTS.length)]!),
      everySec * 1000,
    );
    return () => clearInterval(id);
  }, [on, everySec, run]);
  return null;
}

function useSimulate() {
  const t = useTranslations();
  const simulate = useAppStore((s) => s.simulate);
  const subjects = useAppStore((s) => s.subjects);
  const toast = useToasts((s) => s.push);
  return (kind: SimulatedEvent) => {
    const item = simulate(kind);
    if (!item) toast({ message: t('dev.tool.nothing') });
    else if (kind === 'newItem')
      toast({
        message: t('toast.newItem', {
          subject: (item.subjectId && subjects[item.subjectId]?.name) || t('item.classWide'),
          title: item.title,
        }),
      });
  };
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2 border-t border-line pt-3 first:border-0 first:pt-0">
      <h3 className="text-small font-semibold text-text-2">{title}</h3>
      {children}
    </section>
  );
}

function Toggle({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <label className="flex items-center justify-between gap-3 text-body">
      {label}
      <Switch checked={checked} onChange={onChange} />
    </label>
  );
}

function Panel() {
  const t = useTranslations('dev.tool');
  const router = useRouter();
  const locale = useLocale();
  const { date } = useFormat();
  const now = useNow(1000);
  const ids = useId();
  const classId = useSimClass();
  const dev = useAppStore((s) => s.dev);
  const updateDev = useAppStore((s) => s.updateDev);
  const setRole = useAppStore((s) => s.setRoleOverride);
  const signedIn = useAppStore((s) => s.session.userId !== null);
  const setSignedIn = useAppStore((s) => s.setSignedIn);
  const signIn = useAppStore((s) => s.signIn);
  const myEmail = useAppStore((s) => s.users[s.session.userId ?? '']?.email);
  const theme = useAppStore((s) => s.settings.theme);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const resetDemo = useAppStore((s) => s.resetDemo);
  const simulateGoogle = useAppStore((s) => s.simulateGoogle);
  const realRole = useAppStore((s) =>
    roleInClass({ ...s, dev: { ...s.dev, roleOverride: {} } }, classId),
  );
  const role = dev.roleOverride[classId] ?? realRole;
  const simulate = useSimulate();
  const [route, setRoute] = useState(ROUTES[0]!);
  const pseudo = typeof document !== 'undefined' && document.cookie.includes(`${PSEUDO_COOKIE}=1`);

  const setCookie = (name: typeof LOCALE_COOKIE | typeof PSEUDO_COOKIE, value: string) => {
    writeLangCookie(name, value);
    router.refresh(); // the sign-in pages' messages come from the server (src/i18n/request.ts)
  };
  const setThreshold = (i: number, value: number) => {
    const next = [...dev.thresholds] as [number, number, number, number];
    next[i] = value;
    updateDev({ thresholds: next as Thresholds });
  };
  const travel = (ms: number) =>
    updateDev({ clockOffsetMs: ms === 0 ? 0 : dev.clockOffsetMs + ms });

  return (
    <div className="flex flex-col gap-4 pb-2">
      <Section title={t('viewAs')}>
        {/* Chips rather than a segmented control: four roles don't fit one row at 320px. */}
        <div role="radiogroup" aria-label={t('viewAs')} className="-my-1 flex flex-wrap gap-x-2">
          {ROLES.map((r) => (
            <Chip
              key={r}
              radio
              pressed={role === r}
              disabled={!realRole}
              onClick={() => setRole(classId, r === realRole ? null : r)}
            >
              {t(`roles.${r}`)}
            </Chip>
          ))}
        </div>
        <Toggle label={t('session')} checked={signedIn} onChange={setSignedIn} />
        {/* Switch accounts without the sign-in screen (school accounts only; the Gmail one is refused). */}
        <div role="radiogroup" aria-label={t('signInAs')} className="-my-1 flex flex-wrap gap-x-2">
          {DEMO_ACCOUNTS.slice(0, 4).map((a) => (
            <Chip
              key={a.email}
              radio
              pressed={myEmail === a.email}
              onClick={() => {
                signIn(a);
                router.push('/dashboard');
              }}
            >
              {a.name}
            </Chip>
          ))}
        </div>
      </Section>

      <Section title={t('events')}>
        <div className="flex flex-wrap gap-2">
          {EVENTS.map((kind) => (
            <Button key={kind} variant="secondary" onClick={() => simulate(kind)}>
              {t(`sim.${kind}`)}
            </Button>
          ))}
        </div>
        <Toggle
          label={t('autoplay', { sec: dev.autoplay.everySec })}
          checked={dev.autoplay.on}
          onChange={(on) => updateDev({ autoplay: { ...dev.autoplay, on } })}
        />
        <input
          type="range"
          min={2}
          max={15}
          aria-label={t('autoplayEvery')}
          value={dev.autoplay.everySec}
          onChange={(e) =>
            updateDev({ autoplay: { ...dev.autoplay, everySec: Number(e.target.value) } })
          }
          className="h-11 accent-(--accent)"
        />
      </Section>

      <Section title={t('connection')}>
        <label htmlFor={`${ids}-lat`} className="flex justify-between text-body">
          {t('latency')}
          <span className="text-text-2 tabular-nums">{t('ms', { ms: dev.latencyMs })}</span>
        </label>
        <input
          id={`${ids}-lat`}
          type="range"
          min={0}
          max={2000}
          step={100}
          value={dev.latencyMs}
          onChange={(e) => updateDev({ latencyMs: Number(e.target.value) })}
          className="h-11 accent-(--accent)"
        />
        <Toggle
          label={t('online')}
          checked={dev.online}
          onChange={(online) => updateDev({ online })}
        />
        <Toggle
          label={t('failNext')}
          checked={dev.failNext}
          onChange={(failNext) => updateDev({ failNext })}
        />
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={() => simulateGoogle('revoked')}>
            {t('googleRevoked')}
          </Button>
          <Button variant="secondary" onClick={() => simulateGoogle('error')}>
            {t('googleError')}
          </Button>
        </div>
      </Section>

      <Section title={t('time')}>
        <p className="text-body tabular-nums">
          {t('timeNow', { date: `${date(now, 'weekdayDate')}, ${date(now, 'time')}` })}
        </p>
        <div className="flex flex-wrap gap-2">
          {(
            [
              ['minusDay', -24 * HOUR_MS],
              ['minusHour', -HOUR_MS],
              ['plusHour', HOUR_MS],
              ['plusDay', 24 * HOUR_MS],
              ['resetTime', 0],
            ] as const
          ).map(([key, ms]) => (
            <Button key={key} variant="secondary" onClick={() => travel(ms)}>
              {t(key)}
            </Button>
          ))}
        </div>
      </Section>

      <Section title={t('thresholds')}>
        <p className="text-small text-text-2">{t('thresholdsHint')}</p>
        <div className="grid grid-cols-4 gap-2">
          {dev.thresholds.map((v, i) => (
            <Input
              key={i}
              type="number"
              min={0}
              inputMode="numeric"
              aria-label={t('level', { level: i + 1 })}
              value={v}
              onChange={(e) => setThreshold(i, Number(e.target.value))}
            />
          ))}
        </div>
        <Button variant="ghost" onClick={() => updateDev({ thresholds: DEFAULT_THRESHOLDS })}>
          {t('restore')}
        </Button>
      </Section>

      <Section title={t('display')}>
        <Segmented
          label={t('language')}
          value={locale as AppLocale}
          onChange={(next) => {
            updateSettings({ locale: next });
            setCookie(LOCALE_COOKIE, next);
          }}
          options={LOCALES.map((l) => ({ value: l, label: t(`lang.${l}`) }))}
        />
        <Toggle
          label={t('pseudo')}
          checked={pseudo}
          onChange={(on) => setCookie(PSEUDO_COOKIE, on ? '1' : '0')}
        />
        <Segmented
          label={t('theme')}
          value={theme}
          onChange={(v) => updateSettings({ theme: v })}
          options={THEMES.map((v) => ({ value: v, label: t(v) }))}
        />
      </Section>

      <Section title={t('data')}>
        <div className="flex gap-2">
          <label htmlFor={`${ids}-route`} className="sr-only">
            {t('goTo')}
          </label>
          <select
            id={`${ids}-route`}
            value={route}
            onChange={(e) => setRoute(e.target.value)}
            className="h-11 min-w-0 flex-1 rounded-field border border-field-border bg-surface px-3 text-body"
          >
            {ROUTES.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
          <Button variant="secondary" onClick={() => router.push(route)}>
            {t('go')}
          </Button>
        </div>
        <Button variant="danger" onClick={resetDemo}>
          {t('reset')}
        </Button>
        <details>
          <summary className="flex h-11 cursor-pointer items-center text-body font-medium">
            {t('log', { count: dev.log.length })}
          </summary>
          <ol className="flex flex-col gap-2">
            {dev.log.map((e) => (
              <li key={e.id} className="rounded-chip bg-surface p-2 text-caption">
                <p className="font-semibold">
                  {e.event.type} <span className="font-normal text-text-2">{e.channel}</span>
                </p>
                <pre className="break-all whitespace-pre-wrap text-text-2">
                  {JSON.stringify(e.event)}
                </pre>
              </li>
            ))}
          </ol>
        </details>
      </Section>
    </div>
  );
}
