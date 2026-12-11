// The Me list's one-line summaries follow the language on screen, not the stored default.
import { cleanup, render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import th from '../../../messages/th.json';
import { useAppStore } from '@/store';
import { Settings } from './Settings';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
}));
// Calendar settings show the Google button, which loads Roboto through next/font (build-time only).
vi.mock('next/font/google', () => ({ Roboto: () => ({ className: '' }) }));

const renderThai = () =>
  render(
    <NextIntlClientProvider locale="th" messages={th} timeZone="Asia/Bangkok">
      <Settings />
    </NextIntlClientProvider>,
  );

describe('Me list language summary', () => {
  beforeEach(async () => {
    await useAppStore.persist.rehydrate(); // the app does this on load (skipHydration)
    useAppStore.getState().resetDemo();
    useAppStore.getState().setSignedIn(true);
  });
  afterEach(cleanup); // no Vitest globals, so Testing Library doesn't clean up by itself

  it('shows Thai and 24-hour for a Thai browser with no saved language', () => {
    expect(useAppStore.getState().settings).toMatchObject({ locale: 'en', timeFormat: null });
    renderThai();
    expect(
      screen.getByText(`${th.settings.lang.th}, ${th.settings.time['24h']}`),
    ).toBeInTheDocument();
    expect(screen.queryByText(new RegExp(th.settings.lang.en))).not.toBeInTheDocument();
  });

  it('keeps a chosen time format', () => {
    useAppStore.setState((s) => ({ settings: { ...s.settings, timeFormat: '12h' } }));
    renderThai();
    expect(
      screen.getByText(`${th.settings.lang.th}, ${th.settings.time['12h']}`),
    ).toBeInTheDocument();
  });
});
