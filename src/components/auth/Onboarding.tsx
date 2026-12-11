'use client';

import * as motion from 'motion/react-m';
import { useRouter, useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { formatCode } from '@/domain/classCode';
import { useHydrated } from '@/hooks/useHydrated';
import { spring } from '@/lib/motion';
import { ChevronIcon, ClassIcon, PlusIcon } from '@/components/icons';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { cx } from '@/components/ui/cx';
import { Input, TextField } from '@/components/ui/Input';
import { APP_NAME, appUrl } from '@/lib/brand';
import { copyText, shareOrCopy } from '@/lib/share';
import { CopiedLabel } from '@/components/ui/CopiedLabel';
import { serverActions, useAppStore } from '@/store';
import { selectIsStaff, selectMyClasses } from '@/store/selectors';
import { useToasts } from '@/store/toasts';
import { EntryPage } from './EntryPage';
import { Join } from './Join';

/**
 * Subject suggestions for a new class, in the UI language: the core courses every class takes.
 * Anything else goes in "Other…".
 */
const SUGGESTED = [
  'coreMath',
  'coreScience',
  'coreEnglish',
  'thai',
  'history',
  'pe',
  'art',
  'coding',
  'thaiMusic',
  'health',
  'occupations',
] as const;

/**
 * /onboarding: signed in but no class yet, or adding one. Staff get the teacher first run (Create
 * a class / Join as co-teacher); everyone else enters a class code.
 */
export function Onboarding() {
  const router = useRouter();
  const hydrated = useHydrated();
  const user = useAppStore((s) => (s.session.userId ? s.users[s.session.userId] : undefined));
  const signedIn = useAppStore((s) => s.session.userId !== null);
  const staff = useAppStore(selectIsStaff);

  // /onboarding needs a session.
  useEffect(() => {
    if (hydrated && !signedIn) router.replace('/login?next=/onboarding');
  }, [hydrated, signedIn, router]);

  if (!hydrated || !user) return <div className="min-h-dvh bg-band" />;
  if (staff) return <TeacherFirstRun />;
  return <StudentJoin />;
}

function StudentJoin() {
  const router = useRouter();
  const hasClass = useAppStore((s) => selectMyClasses(s).length > 0);
  return <Join onBack={hasClass ? () => router.push('/dashboard/class') : undefined} />;
}

type Step = 'welcome' | 'create' | 'done' | 'join';

function TeacherFirstRun() {
  const params = useSearchParams();
  const [step, setStep] = useState<Step>(params.get('step') === 'create' ? 'create' : 'welcome');
  const [created, setCreated] = useState<{ id: string } | null>(null);
  if (step === 'join')
    return (
      <Join asTeacher onBack={() => setStep('welcome')} onRequested={() => setStep('welcome')} />
    );
  if (step === 'create')
    return (
      <CreateClass
        onBack={() => setStep('welcome')}
        onCreated={(id) => {
          setCreated({ id });
          setStep('done');
        }}
      />
    );
  if (step === 'done' && created) return <ClassReady classId={created.id} />;
  return <Welcome onCreate={() => setStep('create')} onJoin={() => setStep('join')} />;
}

/** Teacher first run: create a class, or join as co-teacher. Pending requests are listed. */
function Welcome({ onCreate, onJoin }: { onCreate: () => void; onJoin: () => void }) {
  const t = useTranslations('onboarding');
  const router = useRouter();
  const user = useAppStore((s) => s.users[s.session.userId ?? '']);
  const hasClass = useAppStore((s) => selectMyClasses(s).length > 0);
  const pending = useAppStore(
    useShallow((s) =>
      Object.values(s.coTeacherRequests)
        .filter((r) => r.userId === s.session.userId)
        .map((r) => s.classes[r.classId]?.name ?? ''),
    ),
  );
  const option = (primary: boolean) =>
    cx(
      'flex min-h-24 w-full cursor-pointer items-center gap-4 rounded-card border bg-surface p-4 text-left shadow-card active:scale-[.99]',
      primary
        ? 'border-neon/35 shadow-[var(--glow-focus),var(--shadow-card)]'
        : 'border-card-border',
    );
  return (
    <EntryPage
      onBack={hasClass ? () => router.push('/dashboard') : undefined}
      step={t('step', { step: 1, total: 3 })}
      title={t('welcome', { name: user?.fullName ?? '' })}
      subtitle={t('welcomeBody')}
    >
      <button type="button" onClick={onCreate} className={option(true)}>
        <span className="flex size-12 shrink-0 items-center justify-center rounded-row bg-accent-fill text-accent-fg">
          <PlusIcon size={22} strokeWidth={1.9} />
        </span>
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="text-lead font-semibold">{t('create')}</span>
          <span className="text-small text-text-2">{t('createBody')}</span>
        </span>
        <ChevronIcon size={18} className="text-text-2" />
      </button>
      <button type="button" onClick={onJoin} className={option(false)}>
        <span className="flex size-12 shrink-0 items-center justify-center rounded-row bg-accent-soft text-accent">
          <ClassIcon size={22} />
        </span>
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="text-lead font-semibold">{t('joinCoTeacher')}</span>
          <span className="text-small text-text-2">{t('joinCoTeacherBody')}</span>
        </span>
        <ChevronIcon size={18} className="text-text-2" />
      </button>
      {pending.length > 0 && (
        <section
          aria-labelledby="pending"
          className="rounded-card border border-card-border bg-surface p-4 shadow-card"
        >
          <h2 id="pending" className="text-small font-semibold">
            {t('pendingTitle')}
          </h2>
          <ul className="mt-1 text-small text-text-2">
            {pending.map((name) => (
              <li key={name}>{t('pendingRow', { name })}</li>
            ))}
          </ul>
        </section>
      )}
      <p className="mx-0.5 text-small text-text-2">
        {t('signedInAs', { email: user?.email ?? '' })}
      </p>
    </EntryPage>
  );
}

/** Create a class: name, school year, subject chips. */
function CreateClass({
  onBack,
  onCreated,
}: {
  onBack: () => void;
  onCreated: (id: string) => void;
}) {
  const t = useTranslations('onboarding');
  const [name, setName] = useState('');
  const [year, setYear] = useState('');
  const [picked, setPicked] = useState<string[]>([]);
  const [other, setOther] = useState<string | null>(null);
  const [tried, setTried] = useState(false);
  // A double tap, or a tap plus Enter, must not make two classes.
  const busy = useRef(false);
  const [sending, setSending] = useState(false);
  const nameError = name.trim().length < 3 || name.trim().length > 60;
  const suggestions = SUGGESTED.map((k) => t(`subjects.${k}`));
  const extras = picked.filter((p) => !suggestions.includes(p));

  const toggle = (subject: string) =>
    setPicked((list) =>
      list.includes(subject) ? list.filter((x) => x !== subject) : [...list, subject],
    );
  const addOther = () => {
    const value = other?.trim();
    if (value && !picked.includes(value)) setPicked((list) => [...list, value]);
    setOther(null);
  };
  const submit = async (e?: FormEvent) => {
    e?.preventDefault();
    setTried(true);
    if (nameError || busy.current) return;
    busy.current = true;
    setSending(true);
    const room = await serverActions.createClass({ name, schoolYear: year, subjects: picked });
    busy.current = false;
    setSending(false);
    if (room) onCreated(room.id);
  };

  return (
    <EntryPage
      onBack={onBack}
      step={t('step', { step: 2, total: 3 })}
      title={t('createTitle')}
      subtitle={t('createSubtitle')}
      footer={
        <Button size="lg" block disabled={sending} onClick={() => submit()}>
          {t('createSubmit')}
        </Button>
      }
    >
      <form onSubmit={submit} noValidate className="flex flex-col gap-4">
        <TextField
          label={t('className')}
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={t('classNamePlaceholder')}
          maxLength={60}
          required
          data-autofocus
          error={tried && nameError ? t('classNameError') : undefined}
        />
        <TextField
          label={t('schoolYear')}
          hint={t('optional')}
          value={year}
          onChange={(e) => setYear(e.target.value)}
          placeholder={t('schoolYearPlaceholder')}
        />
        <fieldset>
          <legend className="flex w-full items-baseline justify-between text-small font-medium">
            {t('subjectsTitle')}
            <span className="font-normal text-text-2">{t('subjectsLater')}</span>
          </legend>
          <div className="mt-1 flex flex-wrap gap-x-2">
            {[...suggestions, ...extras].map((s) => (
              <Chip key={s} pressed={picked.includes(s)} onClick={() => toggle(s)}>
                {s}
              </Chip>
            ))}
            {other === null ? (
              <Chip pressed={false} onClick={() => setOther('')}>
                {t('other')}
              </Chip>
            ) : (
              <div className="flex w-full gap-2 py-1">
                <label htmlFor="other-subject" className="sr-only">
                  {t('otherLabel')}
                </label>
                <Input
                  id="other-subject"
                  autoFocus
                  value={other}
                  onChange={(e) => setOther(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      addOther();
                    }
                  }}
                />
                <Button variant="secondary" onClick={addOther}>
                  {t('add')}
                </Button>
              </div>
            )}
          </div>
          <p className="mt-1 text-small text-text-2">{t('selected', { count: picked.length })}</p>
        </fieldset>
      </form>
    </EntryPage>
  );
}

/** Class ready: the new code, Copy / Share, next steps. */
function ClassReady({ classId }: { classId: string }) {
  const t = useTranslations('onboarding');
  const router = useRouter();
  const toast = useToasts((s) => s.push);
  const room = useAppStore((s) => s.classes[classId]);
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const id = setTimeout(() => setCopied(false), 1500);
    return () => clearTimeout(id);
  }, [copied]);
  const subjects = useAppStore(
    (s) => Object.values(s.subjects).filter((x) => x.classId === classId).length,
  );
  if (!room) return null;
  const link = `${appUrl()}/join?code=${room.code}`;
  const steps = ['share', 'managers', 'coTeacher'] as const;
  return (
    <EntryPage
      step={t('step', { step: 3, total: 3 })}
      title={t('readyTitle')}
      subtitle={t('readySubtitle', { name: room.name, count: subjects })}
      band={
        <div className="mt-5 rounded-card border border-band-control-border bg-band-control px-4 py-4 text-center">
          <p className="text-caption text-band-text-2">{t('code')}</p>
          {/* The code's letters spring in one by one. */}
          <p
            aria-label={formatCode(room.code)}
            className="mt-1 text-[44px] leading-12 font-medium tracking-[0.12em] tabular-nums"
          >
            {[...formatCode(room.code)].map((ch, i) => (
              <motion.span
                key={i}
                aria-hidden
                className="inline-block whitespace-pre"
                initial={{ opacity: 0, y: 14, scale: 0.6 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                transition={{ ...spring.springy, delay: 0.15 + i * 0.07 }}
              >
                {ch}
              </motion.span>
            ))}
          </p>
          <p className="mt-1 text-caption text-band-text-2">
            {t('joinAt', { url: `${appUrl().replace(/^https?:\/\//, '')}/join` })}
          </p>
        </div>
      }
      footer={
        <Button size="lg" block onClick={() => router.replace('/dashboard')}>
          {t('goOverview')}
        </Button>
      }
    >
      <div className="grid grid-cols-2 gap-2">
        <Button size="lg" onClick={async () => setCopied(await copyText(room.code))}>
          <CopiedLabel copied={copied} idle={t('copy')} done={t('copied')} />
        </Button>
        <Button
          size="lg"
          variant="card"
          onClick={async () => {
            const r = await shareOrCopy({
              title: room.name,
              text: t('shareText', { name: room.name, appName: APP_NAME }),
              url: link,
            });
            if (r === 'copied') toast({ message: t('linkCopied') });
          }}
        >
          {t('share')}
        </Button>
      </div>
      <section
        aria-labelledby="next-steps"
        className="rounded-card border border-card-border bg-surface shadow-card"
      >
        <h2 id="next-steps" className="px-4 pt-3.5 pb-1 text-small font-semibold">
          {t('nextSteps')}
        </h2>
        <ol>
          {steps.map((key, i) => (
            <li key={key} className="flex gap-3 border-line px-4 py-3 not-first:border-t">
              <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-surface-2 text-caption font-semibold text-text-2">
                {i + 1}
              </span>
              <span className="flex flex-col">
                <span className="text-body font-medium">{t(`steps.${key}`)}</span>
                <span className="text-small text-text-2">{t(`steps.${key}Body`)}</span>
              </span>
            </li>
          ))}
        </ol>
      </section>
    </EntryPage>
  );
}
