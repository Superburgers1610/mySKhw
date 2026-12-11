// Toasts. Not persisted, so they live in their own small store.
import { create } from 'zustand';
import type { RealtimeEvent } from '@/domain/types';
import { newId } from '@/lib/id';

export interface Toast {
  id: string;
  /** A bold first line, e.g. "You joined Grade 10, Section B". */
  title?: string;
  /** Omitted for `error` toasts, which use the shared "Couldn't save" text. */
  message?: string;
  /** A check-mark tile (the accent) before the text, for a finished step. */
  success?: boolean;
  /** Extra text for screen readers only, e.g. "Lab report checked off." Never a position (completion privacy). */
  srMessage?: string;
  undo?: RealtimeEvent;
  /** A change the service rejected (it was rolled back); "Try again" runs `retry`. */
  error?: boolean;
  /** With `error`: loading failed (the app shows what it had), not a change. */
  load?: boolean;
  retry?: () => void;
  /** A new version of the app is out; the action reloads. */
  update?: boolean;
}

interface ToastState {
  toasts: Toast[];
  push(t: Omit<Toast, 'id'>): void;
  /** A change failed and was rolled back, so its success toast and Undo don't apply. */
  fail(retry: () => void): void;
  failLoad(retry: () => void): void;
  dismiss(id: string): void;
}

/** At most 2 are visible; older ones are dropped. */
const MAX_TOASTS = 2;

export const useToasts = create<ToastState>()((set) => ({
  toasts: [],
  push: (t) => set((s) => ({ toasts: [...s.toasts, { ...t, id: newId() }].slice(-MAX_TOASTS) })),
  fail: (retry) => set({ toasts: [{ id: newId(), error: true, retry }] }),
  failLoad: (retry) => set({ toasts: [{ id: newId(), error: true, load: true, retry }] }),
  dismiss: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
}));
