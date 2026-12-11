// The public demo build (NEXT_PUBLIC_DEMO_SITE, its own dev server on :3201): sign-in is a role
// picker, pages are noindex, the Dev Tool is off, and Settings can reset the demo.
import { expect, test } from '@playwright/test';
import { messages, SIGNED_OUT } from './helpers';

test.use({ ...SIGNED_OUT, baseURL: 'http://localhost:3201' });

test('the role picker signs in as a teacher, then as a student after a reset', async ({
  page,
}, info) => {
  const m = messages(info);
  const role = (name: string, account: string) =>
    page.getByRole('button', { name }).filter({ hasText: account });

  await page.goto('/');
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex, nofollow');
  await page.goto('/login');
  await expect(page.getByRole('heading', { name: m.auth.demo.title })).toBeVisible();
  await expect(page.getByRole('button', { name: m.auth.continueGoogle })).toHaveCount(0);

  await role(m.auth.demo.roles.teacher, 'Ms. Honey').click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByRole('button', { name: m.dev.tool.open })).toHaveCount(0);

  await page.goto('/settings');
  await expect(page.getByRole('heading', { name: m.settings.demo.title })).toBeVisible();
  await page.getByRole('button', { name: m.settings.demo.reset }).click();
  await expect(page).toHaveURL(/\/login$/);
  await page.waitForLoadState('networkidle'); // a full load: wait for it to hydrate

  await role(m.auth.demo.roles.student, 'Peter Parker').click();
  await expect(page).toHaveURL(/\/dashboard$/);
});
