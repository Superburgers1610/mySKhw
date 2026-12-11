'use client';

import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { formatCode } from '@/domain/classCode';
import type { ClassRoom } from '@/domain/types';
import { useActiveClass } from '@/hooks/useActiveClass';
import { useHydrated } from '@/hooks/useHydrated';
import { useCan } from '@/hooks/useRole';
import { ChevronDownIcon, ShareIcon } from '@/components/icons';
import { ConfirmDialog } from '@/components/item/ConfirmDialog';
import { BandPage } from '@/components/shell/BandPage';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { APP_NAME, appUrl } from '@/lib/brand';
import { copyText, shareOrCopy } from '@/lib/share';
import { CopiedLabel } from '@/components/ui/CopiedLabel';
import { useAppStore } from '@/store';
import { selectIsStaff, selectMyClasses } from '@/store/selectors';
import { useToasts } from '@/store/toasts';
import { ClassSwitcher } from './ClassSwitcher';
import { Members } from './Members';
import { Subjects } from './Subjects';

/**
 * Class page: the code, subjects and members. Every action is gated by can(): subjects for managers
 * and teachers, members for teachers and co-teachers, the code and archiving for the owner, Leave
 * for everyone but the owner.
 */
export function ClassPage() {
  const hydrated = useHydrated();
  const classId = useActiveClass();
  const room = useAppStore((s) => (classId ? s.classes[classId] : undefined));
  if (!hydrated || !room) return <BandPage title="">{null}</BandPage>;
  return <ClassBody room={room} />;
}

function ClassBody({ room }: { room: ClassRoom }) {
  const t = useTranslations('classPage');
  const owner = useAppStore((s) => s.users[room.ownerId]?.fullName ?? '');
  const counts = useAppStore(
    useShallow((s) => [
      Object.values(s.memberships).filter((m) => m.classId === room.id).length,
      Object.values(s.subjects).filter((x) => x.classId === room.id).length,
    ]),
  );
  const classCount = useAppStore((s) => selectMyClasses(s).length);
  const [switcher, setSwitcher] = useState(false);

  const title =
    classCount > 1 ? (
      <button
        type="button"
        onClick={() => setSwitcher(true)}
        aria-haspopup="dialog"
        aria-label={t('switchClass', { name: room.name })}
        className="-my-2 flex max-w-full cursor-pointer items-center gap-1.5 py-2"
      >
        <span className="truncate">{room.name}</span>
        <ChevronDownIcon size={18} className="shrink-0 opacity-80" />
      </button>
    ) : (
      room.name
    );

  return (
    <BandPage
      eyebrow={[owner, room.schoolYear].filter(Boolean).join(', ') || t('eyebrow')}
      title={title}
      desktopAction={<CodeCard room={room} compact />}
    >
      <p className="sr-only">{t('summary', { members: counts[0]!, subjects: counts[1]! })}</p>
      <div className="mb-5 lg:hidden">
        <CodeCard room={room} />
      </div>
      <div className="flex flex-col gap-5 lg:grid lg:grid-cols-[minmax(0,420px)_minmax(0,1fr)] lg:items-start lg:gap-6">
        <Subjects classId={room.id} />
        <Members room={room} />
      </div>
      <Footer room={room} />
      <ClassSwitcher open={switcher} onClose={() => setSwitcher(false)} />
    </BandPage>
  );
}

/** The class code with Copy and Share; the owner can make a new one. */
function CodeCard({ room, compact }: { room: ClassRoom; compact?: boolean }) {
  const t = useTranslations('classPage');
  const toast = useToasts((s) => s.push);
  const regenerate = useAppStore((s) => s.regenerateCode);
  const canRegenerate = useCan('class.regenerateCode', room.id);
  const [copied, setCopied] = useState(false);
  const [confirm, setConfirm] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const id = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(id);
  }, [copied]);
  const host = appUrl().replace(/^https?:\/\//, '');
  const copy = async () => setCopied(await copyText(room.code));
  const share = async () => {
    const r = await shareOrCopy({
      title: room.name,
      text: t('shareText', { name: room.name, appName: APP_NAME }),
      url: `${appUrl()}/join?code=${room.code}`,
    });
    if (r === 'copied') toast({ message: t('linkCopied') });
  };
  const copyButton = (
    <button
      type="button"
      onClick={() => void copy()}
      aria-label={t('copyLabel')}
      className="flex h-11 shrink-0 cursor-pointer items-center rounded-chip bg-accent-fill px-3 text-small font-semibold text-accent-fg"
    >
      <CopiedLabel copied={copied} idle={t('copy')} done={t('copied')} />
    </button>
  );
  const dialog = (
    <ConfirmDialog
      open={confirm}
      title={t('newCodeTitle')}
      body={t('newCodeBody')}
      confirmLabel={t('newCode')}
      onCancel={() => setConfirm(false)}
      onConfirm={() => {
        setConfirm(false);
        const undo = regenerate(room.id);
        if (undo) toast({ message: t('newCodeDone'), undo });
      }}
    />
  );

  if (compact)
    return (
      <div className="flex items-center gap-3 rounded-card border border-band-control-border bg-band-control py-2.5 pr-2.5 pl-4">
        <span className="flex flex-col">
          <span className="text-caption text-band-text-2">{t('code')}</span>
          <span className="text-h2 leading-8 font-medium tracking-[0.12em]">
            {formatCode(room.code)}
          </span>
        </span>
        {copyButton}
        {canRegenerate && (
          <button
            type="button"
            onClick={() => setConfirm(true)}
            className="flex h-11 cursor-pointer items-center rounded-chip border border-band-control-border px-3 text-small font-semibold"
          >
            {t('newCode')}
          </button>
        )}
        {dialog}
      </div>
    );

  return (
    <div className="rounded-card border border-card-border bg-surface px-4 py-3.5 shadow-card">
      <span className="text-caption text-text-2">{t('code')}</span>
      <div className="mt-0.5 flex items-center gap-2.5">
        <span className="min-w-0 flex-1 text-[34px] leading-[42px] font-medium tracking-[0.12em]">
          {formatCode(room.code)}
        </span>
        {copyButton}
        <button
          type="button"
          onClick={() => void share()}
          aria-label={t('shareLabel')}
          className="flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-chip border border-control-border"
        >
          <ShareIcon size={16} />
        </button>
      </div>
      <p className="mt-1 text-caption text-text-2">{t('joinAt', { url: `${host}/join` })}</p>
      {canRegenerate && (
        <button
          type="button"
          onClick={() => setConfirm(true)}
          className="mt-1.5 flex h-11 cursor-pointer items-center"
        >
          <span className="flex h-8 items-center rounded-chip border border-control-border px-2.5 text-caption font-semibold">
            {t('newCode')}
          </span>
        </button>
      )}
      {dialog}
    </div>
  );
}

/** Join or create another class; the owner archives, everyone else can leave. */
function Footer({ room }: { room: ClassRoom }) {
  const t = useTranslations('classPage');
  const router = useRouter();
  const toast = useToasts((s) => s.push);
  const canArchive = useCan('class.archive', room.id);
  const canLeave = useCan('class.leave', room.id);
  const staff = useAppStore(selectIsStaff);
  const archive = useAppStore((s) => s.archiveClass);
  const leave = useAppStore((s) => s.leaveClass);
  const [dialog, setDialog] = useState<'archive' | 'leave' | null>(null);
  const [typed, setTyped] = useState('');

  return (
    <section aria-label={t('more')} className="mt-6 flex flex-col gap-2 lg:max-w-105">
      <Button variant="card" size="lg" onClick={() => router.push('/onboarding')}>
        {t('joinAnother')}
      </Button>
      {staff && (
        <Button variant="card" size="lg" onClick={() => router.push('/onboarding?step=create')}>
          {t('createAnother')}
        </Button>
      )}
      {canArchive && (
        <>
          <Button
            variant="ghost"
            size="lg"
            onClick={() => setDialog('archive')}
            className="border border-danger/35 text-danger"
          >
            {t('archive')}
          </Button>
          <p className="px-0.5 text-caption text-text-2">{t('archiveNote')}</p>
        </>
      )}
      {canLeave && (
        <Button
          variant="ghost"
          size="lg"
          onClick={() => setDialog('leave')}
          className="text-danger"
        >
          {t('leave')}
        </Button>
      )}
      <ConfirmDialog
        open={dialog === 'archive'}
        title={t('archiveTitle', { name: room.name })}
        body={t('archiveBody', { name: room.name })}
        confirmLabel={t('archive')}
        confirmDisabled={typed.trim() !== room.name}
        onCancel={() => setDialog(null)}
        onConfirm={() => {
          setDialog(null);
          const undo = archive(room.id);
          if (undo) toast({ message: t('archived', { name: room.name }), undo });
        }}
      >
        <label className="mt-3 flex flex-col gap-1.5 text-small font-medium">
          {t('typeName')}
          <Input value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" />
        </label>
      </ConfirmDialog>
      <ConfirmDialog
        open={dialog === 'leave'}
        title={t('leaveTitle', { name: room.name })}
        body={t('leaveBody')}
        confirmLabel={t('leave')}
        onCancel={() => setDialog(null)}
        onConfirm={() => {
          setDialog(null);
          if (leave(room.id)) toast({ message: t('left', { name: room.name }) });
        }}
      />
    </section>
  );
}
