import { describe, expect, it } from 'vitest';
import { STORAGE_KEY } from '@/lib/brand';
import { migratePersisted, useAppStore } from './index';
import { createSeed } from './seed';

describe('persist migration', () => {
  it('keeps only the settings, so demo data re-seeds', () => {
    const out = migratePersisted({ settings: { theme: 'dark' }, subjects: { x: {} } });
    expect(out).toEqual({ settings: { theme: 'dark' } });
    expect(migratePersisted(null)).toEqual({});
  });
});

describe('persist writes', () => {
  it("a change before the saved state is read doesn't save the defaults over it", async () => {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ state: { settings: { theme: 'light' } }, version: 7 }),
    );
    useAppStore.getState().updateDev({ online: true }); // the Offline banner's effect, on mount
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY)!).state.settings).toEqual({
      theme: 'light',
    });
    await useAppStore.persist.rehydrate();
    expect(useAppStore.getState().settings.theme).toBe('light');
    useAppStore.getState().updateSettings({ theme: 'dark' }); // after it, changes save
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY)!).state.settings.theme).toBe('dark');
  });
});

// After 'persist writes': that test needs the store not yet rehydrated.
describe('themes from an old accent', () => {
  it('maps an accent preset saved before themes existed to the nearest themes', async () => {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ state: { settings: { theme: 'dark', accent: 'teal' } }, version: 7 }),
    );
    await useAppStore.persist.rehydrate();
    expect(useAppStore.getState().settings).toMatchObject({
      theme: 'dark',
      lightTheme: 'ocean',
      darkTheme: 'forest',
    });
  });
});

describe('seed subject colors', () => {
  it('uses only the v5 slots, with PE and Art neutral', () => {
    const slots = new Set([
      'blue',
      'teal',
      'green',
      'ochre',
      'rust',
      'wine',
      'violet',
      'olive',
      'pine',
      'plum',
      'neutral',
    ]);
    const subjects = Object.values(createSeed(new Date('2026-09-24T09:00:00+07:00')).subjects);
    for (const s of subjects) expect(slots).toContain(s.color);
    expect(subjects.find((s) => s.name === 'PE')?.color).toBe('neutral');
    expect(subjects.find((s) => s.name === 'Art')?.color).toBe('neutral');
  });
});
