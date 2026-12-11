// Dev Tool and the Role Simulator. Runs in all four projects.
import { expect, test, type Page } from '@playwright/test';
import { createSeed, DEMO_USER_ID } from '../../src/store/seed';
import { actAs, messages, openDevTool } from './helpers';

const NOW = new Date('2026-09-23T10:00:00+07:00');
const row = (page: Page, title: string) => page.getByRole('checkbox', { name: new RegExp(title) });

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(NOW);
  await page.goto('/dashboard');
  await expect(page.locator('section[aria-labelledby^="group-"] li').first()).toBeVisible();
});

test('the wrench and Shift+D open it; the app opens as a plain Student', async ({ page }, info) => {
  const m = messages(info);
  // No "Viewing as" chip: the demo user's real role is Student.
  await expect(page.getByText(m.dev.tool.viewingAs.replace('{role}', ''))).toHaveCount(0);
  const tool = await openDevTool(page, info);
  await expect(
    tool.getByRole('radio', { name: m.dev.tool.roles.STUDENT, exact: true }),
  ).toHaveAttribute('aria-checked', 'true');
  await page.keyboard.press('Escape');
  await expect(tool).toHaveCount(0);
  await page.keyboard.press('Shift+D');
  await expect(tool).toBeVisible();
});

test('Role Simulator: "Viewing as" chip, manager powers, × goes back', async ({ page }, info) => {
  const m = messages(info);
  await actAs(page, info, 'STUDENT_MANAGER');
  const chip = page.getByRole('button', {
    name: m.dev.tool.stopViewing.replace('{role}', m.dev.tool.roles.STUDENT_MANAGER),
  });
  await expect(chip).toBeVisible();
  await page.getByRole('button', { name: m.hub.fab }).first().click();
  await expect(page.getByRole('dialog', { name: m.form.newClass })).toBeVisible();
  await page.keyboard.press('Escape');
  await chip.click();
  await expect(chip).toHaveCount(0);
  await page.getByRole('button', { name: m.hub.fab }).first().click();
  await expect(page.getByRole('dialog', { name: m.task.new })).toBeVisible();
});

test('simulated new item arrives with a toast', async ({ page }, info) => {
  const m = messages(info);
  const tool = await openDevTool(page, info);
  await tool.getByRole('button', { name: m.dev.tool.sim.newItem }).click();
  await expect(page.getByText(new RegExp(m.toast.newItem.split('{')[0]!.trim()))).toBeVisible();
});

test('offline: banner, changes queue and apply at once; back online clears it', async ({
  page,
}, info) => {
  const m = messages(info);
  const tool = await openDevTool(page, info);
  await tool.getByRole('switch', { name: m.dev.tool.online }).click();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('status').filter({ hasText: m.shell.offline })).toBeVisible();
  await row(page, 'Worksheet 5.2').click();
  await expect(page.getByText(m.toast.checkedOff, { exact: true })).toBeVisible(); // optimistic
  await openDevTool(page, info);
  await tool.getByRole('switch', { name: m.dev.tool.online }).click();
  await expect(page.getByText(m.shell.offline)).toHaveCount(0);
});

test('fail next change: rolled back with Try again', async ({ page }, info) => {
  const m = messages(info);
  const tool = await openDevTool(page, info);
  await tool.getByRole('switch', { name: m.dev.tool.failNext }).click();
  await page.keyboard.press('Escape');
  await row(page, 'Worksheet 5.2').click();
  await expect(page.getByText(m.toast.failed)).toBeVisible();
  await expect(row(page, 'Worksheet 5.2')).not.toBeChecked(); // rolled back
  await page.getByRole('button', { name: m.toast.retry }).click();
  await expect(page.getByText(m.toast.checkedOff, { exact: true })).toHaveCount(0);
  await expect(page.getByText(m.toast.failed)).toHaveCount(0);
});

test('time travel moves "today"; session toggle signs out and back in', async ({ page }, info) => {
  const m = messages(info);
  const title = page.locator('h1').first();
  const before = await title.textContent();
  const tool = await openDevTool(page, info);
  await tool.getByRole('button', { name: m.dev.tool.plusDay }).click();
  await expect(title).not.toHaveText(before!);
  await tool.getByRole('button', { name: m.dev.tool.resetTime }).click();
  await expect(title).toHaveText(before!);

  await tool.getByRole('switch', { name: m.dev.tool.session }).click();
  await expect(page).toHaveURL(/\/login\?next=%2Fdashboard$/); // the route guard
  await openDevTool(page, info, 'shortcut');
  await page
    .getByRole('dialog', { name: m.dev.tool.title })
    .getByRole('switch', { name: m.dev.tool.session })
    .click();
  await expect(page).toHaveURL(/\/dashboard$/); // back where they were (?next=)
  await expect(page.locator('section[aria-labelledby^="group-"] li').first()).toBeVisible();
});

test('language and theme switch and persist', async ({ page }, info) => {
  const m = messages(info);
  const other = info.project.name.endsWith('-th') ? 'en' : 'th';
  const tool = await openDevTool(page, info);
  await tool.getByRole('radio', { name: m.dev.tool.dark }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await tool.getByRole('radio', { name: m.dev.tool.lang[other] }).click();
  await expect(page.locator('html')).toHaveAttribute('lang', other);
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(page.locator('html')).toHaveAttribute('lang', other);
});

test('privacy: peer check-offs change counts only, never names', async ({ page }, info) => {
  const m = messages(info);
  for (const role of ['STUDENT', 'STUDENT_MANAGER'] as const) {
    await actAs(page, info, role);
    const tool = await openDevTool(page, info);
    for (let i = 0; i < 3; i++)
      await tool.getByRole('button', { name: m.dev.tool.sim.peerCheck }).click();
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: /Lab report: titration/ }).click();
    await expect(page.getByText(m.item.progress).filter({ visible: true })).toBeVisible();
    const body = await page.locator('body').innerText();
    // Nobody's full name, anywhere (the poster shows as "Hermione G.", which is on purpose).
    for (const u of Object.values(createSeed(NOW).users))
      if (u.id !== DEMO_USER_ID) expect(body).not.toContain(u.fullName);
    await page.goto('/dashboard');
  }
});
