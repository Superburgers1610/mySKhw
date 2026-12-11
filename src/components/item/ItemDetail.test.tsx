// Completion privacy: the item drawer never names who completed an item, for Students or Student
// Managers. This test guards that rule; do not delete or weaken it.
import { render } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { beforeEach, describe, expect, it } from 'vitest';
import messages from '../../../messages/en.json';
import { buildFeedItems } from '@/domain/feed';
import { shortName } from '@/domain/format';
import type { ClassRole } from '@/domain/permissions';
import { useAppStore } from '@/store';
import { MAIN_CLASS_ID } from '@/store/demo';
import { DEMO_USER_ID } from '@/store/seed';
import { selectEntityData } from '@/store/selectors';
import { ItemPanel, type ClassItem } from './ItemDetail';

const ITEM = 'a-lab-report';
const NOW = new Date('2026-09-23T10:00:00+07:00');

function renderDrawer() {
  const s = useAppStore.getState();
  const item = buildFeedItems(selectEntityData(s), DEMO_USER_ID).find(
    (i): i is ClassItem => i.kind === 'class' && i.assignment.id === ITEM,
  )!;
  const view = render(
    <NextIntlClientProvider locale="en" messages={messages} timeZone="Asia/Bangkok">
      <ItemPanel item={item} now={NOW} onClose={() => {}} onEdit={() => {}} onToggle={() => {}} />
    </NextIntlClientProvider>,
  );
  return { item, container: view.container, text: view.container.textContent ?? '' };
}

describe('item drawer privacy', () => {
  beforeEach(() => {
    useAppStore.getState().resetDemo();
    useAppStore.getState().setSignedIn(true);
  });

  it.each<ClassRole>(['STUDENT', 'STUDENT_MANAGER'])('%s sees counts, never completers', (role) => {
    useAppStore.getState().setRoleOverride(MAIN_CLASS_ID, role);
    const s = useAppStore.getState();
    const a = s.assignments[ITEM]!;
    const completers = Object.values(s.completions)
      .filter((c) => c.assignmentId === ITEM && c.userId !== DEMO_USER_ID)
      .map((c) => s.users[c.userId]!)
      // The poster and editor are named on purpose ("Posted by Hermione G."): skip them if they also
      // completed it, so the check stays about completion.
      .filter((u) => u.id !== a.createdBy && u.id !== a.updatedBy);
    expect(completers.length).toBeGreaterThan(3);

    const { item, text } = renderDrawer();
    expect(text).toContain(`of ${item.eligibleCount} done`); // the anonymous count is there
    for (const u of completers) {
      expect(text).not.toContain(u.fullName);
      expect(text).not.toContain(shortName(u.fullName));
    }
    // No completion times either.
    for (const c of Object.values(s.completions).filter((x) => x.assignmentId === ITEM))
      expect(text).not.toContain(new Date(c.completedAt).toLocaleTimeString('en-US'));
  });

  it('Edit and Delete only for roles that can manage (can())', () => {
    const buttons = (c: HTMLElement) =>
      [messages.item.edit, messages.item.delete].map((name) =>
        c.querySelector(`button[aria-label="${name}"]`),
      );
    useAppStore.getState().setRoleOverride(MAIN_CLASS_ID, 'STUDENT');
    expect(buttons(renderDrawer().container)).toEqual([null, null]);
    useAppStore.getState().setRoleOverride(MAIN_CLASS_ID, 'STUDENT_MANAGER');
    expect(buttons(renderDrawer().container).every(Boolean)).toBe(true);
  });
});
