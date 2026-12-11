import { expect, type Page, type TestInfo } from '@playwright/test';
import en from '../../messages/en.json';
import th from '../../messages/th.json';

export type SimRole = 'STUDENT' | 'STUDENT_MANAGER' | 'CO_TEACHER' | 'OWNER';

export const messages = (info: TestInfo) => (info.project.name.endsWith('-th') ? th : en);

/** Opens the Dev Tool from the band's wrench, or with Shift+D where there is no band. */
export async function openDevTool(
  page: Page,
  info: TestInfo,
  via: 'wrench' | 'shortcut' = 'wrench',
) {
  if (via === 'shortcut') await page.keyboard.press('Shift+D');
  else
    await page
      .getByRole('button', { name: messages(info).dev.tool.open })
      .first()
      .click();
  return page.getByRole('dialog', { name: messages(info).dev.tool.title });
}

/** Signs in through the mock Google chooser with one of the demo accounts. */
export async function signInWithGoogle(page: Page, info: TestInfo, email: string) {
  const m = messages(info);
  await page
    .getByRole('button', { name: m.auth.continueGoogle })
    .filter({ visible: true })
    .first()
    .click();
  await page
    .getByRole('dialog', { name: m.auth.picker.title })
    .getByRole('button', { name: email })
    .click();
}

/** A context with no session (auth.spec.ts): `test.use(SIGNED_OUT)`. */
export const SIGNED_OUT = { storageState: { cookies: [], origins: [] } };

/** The Role Simulator in the Dev Tool (NEXT_PUBLIC_DEV_TOOLS=true in playwright.config). */
export async function actAs(page: Page, info: TestInfo, role: SimRole) {
  await page.goto('/dashboard');
  const tool = await openDevTool(page, info);
  await tool.getByRole('radio', { name: messages(info).dev.tool.roles[role], exact: true }).click();
  await page.keyboard.press('Escape');
  await expect(tool).toHaveCount(0);
}
