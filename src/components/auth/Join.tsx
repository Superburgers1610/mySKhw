'use client';

import * as motion from 'motion/react-m';
import { useRouter, useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState, type MouseEvent } from 'react';
import { DEMO_CODES } from '@/store/demo';
import { CODE_LENGTH, formatCode, isValidCode, normalizeCode } from '@/domain/classCode';
import { useHydrated } from '@/hooks/useHydrated';
import { CopyIcon } from '@/components/icons';
import { Button } from '@/components/ui/Button';
import { USE_SUPABASE } from '@/services/supabase';
import { confetti } from '@/lib/effects';
import { dur, ease } from '@/lib/motion';
import { serverActions, useAppStore, type ClassPreview } from '@/store';
import { useToasts } from '@/store/toasts';
import { CodeInput, SWEEP_MS } from './CodeInput';
import { EntryPage } from './EntryPage';

/** The class lookup takes a moment, like the real rate-limited preview endpoint. */
const LOOKUP_MS = 500;

type Status = 'idle' | 'checking' | 'found' | 'notFound' | 'requested' | 'already';

interface JoinProps {
  /** Pre-filled from /join?code=… */
  initialCode?: string;
  /** Where Back goes; none in onboarding. */
  onBack?: () => void;
  /** "Join as co-teacher" from the teacher first run: the same screen, other words. */
  asTeacher?: boolean;
  /** After a co-teacher request, back to the teacher first run. */
  onRequested?: () => void;
}

/**
 * Join a class: code → class preview → joined, with no role step. Signed in first (/join sends
 * anyone else to sign-in), so someone already in a class never needs it. A staff account sends a
 * co-teacher request instead.
 */
export function Join({ initialCode = '', onBack, asTeacher, onRequested }: JoinProps) {
  const t = useTranslations('join');
  const router = useRouter();
  const hydrated = useHydrated();
  const toast = useToasts((s) => s.push);
  const input = useRef<HTMLInputElement>(null);
  const [code, setCode] = useState(normalizeCode(initialCode));
  const [status, setStatus] = useState<Status>(isValidCode(code) ? 'checking' : 'idle');
  const [preview, setPreview] = useState<ClassPreview | null>(null);

  // A full code looks the class up; anything shorter goes back to typing.
  useEffect(() => {
    if (!hydrated || !isValidCode(code)) return;
    let live = true;
    const id = setTimeout(async () => {
      const found = await serverActions.previewClass(code);
      if (!live) return;
      setPreview(found);
      setStatus(found ? 'found' : 'notFound');
    }, LOOKUP_MS);
    return () => {
      live = false;
      clearTimeout(id);
    };
  }, [code, hydrated]);

  const edit = (next: string) => {
    setCode(next);
    setStatus(isValidCode(next) ? 'checking' : 'idle');
  };
  const clear = () => {
    edit('');
    input.current?.focus();
  };
  const paste = async () => {
    try {
      edit(normalizeCode(await navigator.clipboard.readText()));
    } catch {
      input.current?.focus(); // no clipboard access: the field takes a long-press paste
    }
  };

  // One join per tap: a second call would answer "already" and replace the success.
  const busy = useRef(false);
  const [sending, setSending] = useState(false);
  const join = async (e?: MouseEvent<HTMLButtonElement>) => {
    const from = e?.currentTarget; // read now: React clears it once the handler awaits
    if (busy.current) return;
    busy.current = true;
    setSending(true);
    const result = await serverActions.joinClass(code).finally(() => {
      busy.current = false;
      setSending(false);
    });
    if (result.kind === 'joined') {
      // Confetti from the Join button; its layer outlives the page change.
      if (from) confetti(from, { count: 18 });
      // One line: the reminders question waits in the hub (ui.askReminders), not in the toast.
      toast({ success: true, title: t('joinedTitle', { name: result.classRoom.name }) });
      router.replace('/dashboard');
    } else if (result.kind === 'notFound') setStatus('notFound');
    else setStatus(result.kind);
  };

  const step2 = status === 'found';
  const heading =
    status === 'requested'
      ? t('requestedTitle')
      : status === 'already'
        ? t('alreadyTitle')
        : step2
          ? t('foundTitle')
          : asTeacher
            ? t('teacherTitle')
            : t('title');
  const sub =
    status === 'requested'
      ? t('requestedBody', { name: preview?.classRoom.name ?? '', teacher: preview?.teacher ?? '' })
      : status === 'already'
        ? t('alreadyBody', { name: preview?.classRoom.name ?? '' })
        : step2
          ? t('foundBody')
          : asTeacher
            ? t('teacherBody')
            : t('bodySignedIn');

  return (
    <EntryPage
      onBack={onBack}
      step={
        status === 'requested' || status === 'already'
          ? undefined
          : t('step', { step: step2 ? 2 : 1 })
      }
      title={heading}
      subtitle={sub}
      band={
        status === 'requested' || status === 'already' ? undefined : (
          <CodeInput
            ref={input}
            value={code}
            onChange={edit}
            state={status === 'found' ? 'found' : status === 'notFound' ? 'notFound' : 'idle'}
            error={status === 'notFound' ? t('notFound', { code: formatCode(code) }) : undefined}
          />
        )
      }
    >
      {(status === 'idle' || status === 'notFound') && (
        <>
          <h2 className="text-h3 font-semibold">{t('whereTitle')}</h2>
          <p className="-mt-1.5 text-body text-text-2">{t('whereCode')}</p>
          {status === 'idle' ? (
            <Button variant="secondary" size="lg" onClick={() => void paste()} className="mt-2">
              <CopyIcon size={16} />
              {t('paste')}
            </Button>
          ) : (
            <Button size="lg" onClick={clear} className="mt-2">
              {t('clear')}
            </Button>
          )}
          {status === 'idle' && !USE_SUPABASE && <DemoCodes onPick={edit} />}
        </>
      )}
      {status === 'checking' && (
        <p role="status" className="py-3 text-center text-body text-text-2">
          {t('checking')}
        </p>
      )}
      {step2 && preview && (
        <>
          <PreviewCard preview={preview} />
          <Button size="lg" onClick={join} disabled={sending} className="mt-2">
            {asTeacher ? t('requestJoin') : t('join')}
          </Button>
          <p className="text-center text-caption text-text-2">
            {asTeacher ? t('teacherNote') : t('studentNote')}
          </p>
          <Button variant="ghost" onClick={clear}>
            {t('another')}
          </Button>
        </>
      )}
      {status === 'requested' && (
        <Button size="lg" onClick={onRequested ?? (() => router.replace('/onboarding'))}>
          {t('done')}
        </Button>
      )}
      {status === 'already' && (
        <Button size="lg" onClick={() => router.replace('/dashboard')}>
          {t('goToDashboard')}
        </Button>
      )}
    </EntryPage>
  );
}

/** Class preview: name, year and teacher, and three counts. Never students' names. */
function PreviewCard({ preview }: { preview: ClassPreview }) {
  const t = useTranslations('join');
  const { classRoom: c } = preview;
  const stats = [
    [preview.students, t('classmates', { count: preview.students })],
    [preview.subjects, t('subjects', { count: preview.subjects })],
    [preview.dueThisWeek, t('dueThisWeek')],
  ] as const;
  return (
    // The card rises in once the cells' blue sweep has passed.
    <motion.section
      aria-label={c.name}
      initial={{ opacity: 0, y: 12 }}
      animate={{
        opacity: 1,
        y: 0,
        transition: { duration: dur.base, ease: ease.out, delay: (CODE_LENGTH * SWEEP_MS) / 1000 },
      }}
      className="rounded-card border border-neon/35 bg-surface p-4 shadow-[var(--glow-focus),var(--shadow-card)]"
    >
      <div className="flex items-center gap-3">
        <ClassBadge name={c.name} />
        <div className="flex min-w-0 flex-col">
          <h2 className="text-lead font-semibold">{c.name}</h2>
          <p className="text-small text-text-2">
            {[c.schoolYear, preview.teacher].filter(Boolean).join(' · ')}
          </p>
        </div>
      </div>
      <dl className="mt-3.5 grid grid-cols-3 gap-2">
        {stats.map(([value, label]) => (
          <div key={label} className="flex flex-col-reverse rounded-field bg-surface-2 px-3 py-2.5">
            <dt className="text-caption text-text-2">{label}</dt>
            <dd className="text-h3 font-semibold tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
    </motion.section>
  );
}

/** "10B" from "Grade 10, Section B": the class tile in JoinFound. */
function classShort(name: string): string {
  const digits = name.match(/\d+/)?.[0] ?? '';
  const letter = name.match(/\b([A-Z])\s*$/)?.[1] ?? '';
  if (digits) return `${digits}${letter}`;
  return name
    .split(/\s+/)
    .map((w) => w[0] ?? '')
    .join('')
    .slice(0, 2)
    .toUpperCase();
}

export function ClassBadge({ name, active = true }: { name: string; active?: boolean }) {
  return (
    <span
      aria-hidden
      className={
        active
          ? 'flex size-12 shrink-0 items-center justify-center rounded-row bg-accent-fill text-body font-semibold text-accent-fg'
          : 'flex size-12 shrink-0 items-center justify-center rounded-row bg-surface-2 text-body font-semibold text-text-2'
      }
    >
      {classShort(name)}
    </span>
  );
}

/** "Try a demo code" (the mock only: these classes exist only in the demo data). */
function DemoCodes({ onPick }: { onPick: (code: string) => void }) {
  const t = useTranslations('join');
  return (
    <div className="mt-2">
      <p className="flex items-center gap-3 text-small text-text-2">
        <span className="h-px flex-1 bg-line" />
        {t('demoCodes')}
        <span className="h-px flex-1 bg-line" />
      </p>
      <div className="mt-3 grid grid-cols-2 gap-2 min-[360px]:grid-cols-4">
        {DEMO_CODES.map((c) => (
          <button
            key={c}
            type="button"
            onClick={() => onPick(c)}
            className="h-11 cursor-pointer rounded-field border border-card-border text-small font-semibold tracking-wide whitespace-nowrap text-accent active:bg-surface-2"
          >
            {formatCode(c)}
          </button>
        ))}
      </div>
    </div>
  );
}

/**
 * /join: `?code=` pre-fills; Back goes to the hub. Signed out, it goes to sign-in first, which
 * comes back here with the code (useForward).
 */
export function JoinRoute() {
  const router = useRouter();
  const params = useSearchParams();
  const hydrated = useHydrated();
  const signedIn = useAppStore((s) => s.session.userId !== null);
  const query = params.toString();
  useEffect(() => {
    if (hydrated && !signedIn)
      router.replace(`/login?next=${encodeURIComponent(query ? `/join?${query}` : '/join')}`);
  }, [hydrated, signedIn, query, router]);
  if (!hydrated || !signedIn) return <div className="min-h-dvh bg-band" />;
  return <Join initialCode={params.get('code') ?? ''} onBack={() => router.push('/dashboard')} />;
}
