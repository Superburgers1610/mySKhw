// Me and settings.
import { expect, test, type Page, type TestInfo } from '@playwright/test';
import en from '../../messages/en.json';
import th from '../../messages/th.json';
import { messages } from './helpers';

const NOW = new Date('2026-09-23T10:00:00+07:00');
const desktop = (info: TestInfo) => info.project.name.startsWith('desktop');
test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(NOW);
});

const m = (info: TestInfo) => messages(info).settings;
const fill = (s: string, vars: Record<string, string | number>) =>
  Object.entries(vars).reduce((out, [k, v]) => out.replace(`{${k}}`, String(v)), s);

async function openSection(
  page: Page,
  info: TestInfo,
  section: keyof ReturnType<typeof m>['sections'],
) {
  await page.goto(`/settings/${section}`);
  const name = m(info).sections[section];
  if (desktop(info))
    await expect(
      page.getByRole('navigation', { name: m(info).title }).locator('a[aria-current=page]'),
    ).toContainText(name);
  else await expect(page.getByRole('heading', { name, level: 1 })).toBeVisible();
}

test('Me lists every section and opens one (MePhone / rail)', async ({ page }, info) => {
  const s = m(info);
  await page.goto('/settings');
  for (const k of [
    'appearance',
    'language',
    'notifications',
    'calendar',
    'install',
    'help',
    'privacy',
  ] as const)
    await expect(page.getByRole('link', { name: s.sections[k] }).first()).toBeVisible();
  await page.getByRole('link', { name: s.sections.appearance }).first().click();
  await expect(page).toHaveURL(/\/settings\/appearance$/);
  await expect(page.getByRole('radiogroup', { name: s.appearance.theme })).toBeVisible();
});

test('Appearance changes mode, theme and density live', async ({ page }, info) => {
  const s = m(info);
  const names = messages(info).themes;
  await openSection(page, info, 'appearance');
  const html = page.locator('html');
  await page.getByRole('radio', { name: s.theme.dark }).click();
  await expect(html).toHaveAttribute('data-theme', 'dark');
  await expect(html).toHaveAttribute('data-palette', 'graphite'); // the default dark
  // Picker A: six dark themes, then "Show all" opens the rest in place.
  const darkGrid = page.getByRole('radiogroup', { name: s.appearance.darkTheme });
  await expect(darkGrid.getByRole('radio')).toHaveCount(6);
  await page.getByRole('button', { name: s.appearance.showAll.replace('{count}', '21') }).click();
  await darkGrid.getByRole('radio', { name: names.moss }).click();
  await expect(html).toHaveAttribute('data-palette', 'moss');
  // The light theme is kept for light mode.
  await page
    .getByRole('radiogroup', { name: s.appearance.lightTheme })
    .getByRole('radio', { name: names.paper })
    .click();
  await expect(html).toHaveAttribute('data-palette', 'moss');
  await page.getByRole('radio', { name: s.theme.light }).click();
  await expect(html).toHaveAttribute('data-palette', 'paper');
  await page.getByRole('radio', { name: s.theme.dark }).click();
  await page.getByRole('switch', { name: s.appearance.compact }).click();
  await expect(html).toHaveAttribute('data-density', 'compact');
  await page.reload();
  await expect(html).toHaveAttribute('data-theme', 'dark'); // persisted
});

test('Language switches app language and year format', async ({ page }, info) => {
  const s = m(info);
  await openSection(page, info, 'language');
  // The preview follows the choice in both languages.
  const preview = page.getByText(s.language.previewLabel).locator('..');
  await page.getByRole('radio', { name: s.language.buddhist }).click();
  await expect(preview).toContainText('2569');
  await page.getByRole('radio', { name: s.language.gregorian }).click();
  await expect(preview).toContainText('2026');
  await page.reload();
  await expect(preview).toContainText('2026'); // persisted
  const other = info.project.name.endsWith('-th') ? 'en' : 'th';
  await page.getByRole('radio', { name: s.langNative[other] }).click();
  const next = other === 'th' ? th : en;
  await expect(page.getByRole('radiogroup', { name: next.settings.language.year })).toBeVisible();
});

test('Notifications: add and remove a reminder time', async ({ page }, info) => {
  const s = m(info).notify;
  await openSection(page, info, 'notifications');
  const remove = page.getByRole('button', { name: fill(s.removeTime, { time: '' }) });
  const before = await remove.count();
  await page.getByRole('button', { name: s.addTime }).first().click();
  const sheet = page.getByRole('dialog', { name: s.addTime });
  await sheet.getByRole('button').filter({ hasText: /\d/ }).first().click();
  await expect(sheet).toHaveCount(0);
  await expect(remove).toHaveCount(before + 1);
  await remove.first().click();
  await expect(remove).toHaveCount(before);
  await page.getByRole('button', { name: s.test }).click();
  await expect(page.getByText(fill(s.testTitle, { appName: 'mySKhw' })).first()).toBeVisible();
});

test('Calendar: connect, sync, disconnect Google; copy, reset, download the feed', async ({
  page,
  context,
}, info) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const s = m(info).calendar;
  await openSection(page, info, 'calendar');
  await page.getByRole('button', { name: s.connect }).click();
  await page.getByRole('dialog').getByRole('button', { name: s.continue }).click();
  await expect(page.getByRole('button', { name: s.syncNow })).toBeVisible();
  await expect(page.getByText('peter.par@student.sk.ac.th')).toBeVisible();
  await page.getByRole('button', { name: s.disconnect }).click();
  await page.getByRole('dialog').getByRole('button', { name: s.disconnect }).click();
  await expect(page.getByRole('button', { name: s.connect })).toBeVisible();

  const url = page.getByRole('textbox', { name: s.feedUrl });
  const first = await url.inputValue();
  expect(first).toMatch(/^webcal:/);
  await page.getByRole('button', { name: s.copy }).click();
  await expect(page.getByRole('button', { name: s.copied })).toBeVisible();
  await page.getByRole('button', { name: s.reset }).click();
  await page.getByRole('dialog').getByRole('button', { name: s.reset }).click();
  await expect(url).not.toHaveValue(first);
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: s.download }).click();
  expect((await download).suggestedFilename()).toMatch(/\.ics$/);
});

test('Sign out returns to sign-in', async ({ page }, info) => {
  await page.goto('/settings');
  await page.getByRole('button', { name: m(info).signOut }).click();
  await expect(page).toHaveURL(/\/login/);
});

test('Delete account leaves classes and signs out', async ({ page }, info) => {
  const d = m(info).data;
  await openSection(page, info, 'privacy');
  await page.getByRole('button', { name: d.deleteButton }).click();
  await page.getByRole('dialog').getByRole('button', { name: d.deleteButton }).click();
  await expect(page).toHaveURL(/\/login/);
});

test('Terms and privacy are public', async ({ browser }, info) => {
  const ctx = await browser.newContext({
    storageState: { cookies: [], origins: [] },
    locale: info.project.use.locale,
  });
  const page = await ctx.newPage();
  await page.goto('/privacy');
  await expect(
    page.getByRole('heading', { name: messages(info).legal.privacyTitle }),
  ).toBeVisible();
  await page.goto('/terms');
  await expect(page.getByRole('heading', { name: messages(info).legal.termsTitle })).toBeVisible();
  await ctx.close();
});
