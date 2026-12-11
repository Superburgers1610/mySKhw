// Keeps Chrome/Android's `beforeinstallprompt` so "Install app" can use it. iOS has no prompt,
// so the UI shows the Add to Home Screen steps instead.
import { useSyncExternalStore } from 'react';

interface InstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

let deferred: InstallPromptEvent | null = null;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());

/** Called once on the client (Providers). */
export function listenForInstall(): () => void {
  const onPrompt = (e: Event) => {
    e.preventDefault();
    deferred = e as InstallPromptEvent;
    notify();
  };
  const onInstalled = () => {
    deferred = null;
    notify();
  };
  window.addEventListener('beforeinstallprompt', onPrompt);
  window.addEventListener('appinstalled', onInstalled);
  return () => {
    window.removeEventListener('beforeinstallprompt', onPrompt);
    window.removeEventListener('appinstalled', onInstalled);
  };
}

export type InstallState = 'installed' | 'prompt' | 'ios' | 'manual';

function state(): InstallState {
  if (matchMedia('(display-mode: standalone)').matches) return 'installed';
  if (deferred) return 'prompt';
  return /iphone|ipad|ipod/i.test(navigator.userAgent) ? 'ios' : 'manual';
}

export const useInstallState = (): InstallState =>
  useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    state,
    () => 'manual',
  );

export async function promptInstall(): Promise<boolean> {
  if (!deferred) return false;
  await deferred.prompt();
  const { outcome } = await deferred.userChoice;
  deferred = null;
  notify();
  return outcome === 'accepted';
}
