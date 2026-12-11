// Hub: the iPhone SE budget, check-off with undo, personal tasks, URL filters, and privacy.
// Runs in all four projects (375 / 1440 × en / th). Labels come from the message files, so the
// same test covers both languages.
import { expect, test, type Page } from '@playwright/test';
import en from '../../messages/en.json';
import th from '../../messages/th.json';
import { createSeed, DEMO_USER_ID } from '../../src/store/seed';

/** Wednesday 23 Sep 2026, 10:00 in Bangkok: the seed and the budget are laid out for this moment. */
const NOW = new Date('2026-09-23T10:00:00+07:00');
const messages = (project: string) => (project.endsWith('-th') ? th : en);
const rows = (page: Page) => page.locator('section[aria-labelledby^="group-"] li');

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(NOW);
  await page.goto('/dashboard');
  await expect(rows(page).first()).toBeVisible();
});

test('iPhone SE budget: first row ≤ 300 px and ≥ 4 full rows', async ({ page }, info) => {
  test.skip(!info.project.name.startsWith('mobile'), 'phone budget only');
  const nav = await page.getByRole('navigation').first().boundingBox();
  const boxes = await rows(page).evaluateAll((els) =>
    els.map((e) => {
      const r = e.getBoundingClientRect();
      return { top: r.top, bottom: r.bottom };
    }),
  );
  const navTop = nav!.y;
  const fullRows = boxes.filter((b) => b.top >= 0 && b.bottom <= navTop).length;
  console.log(
    `${info.project.name}: first row at ${Math.round(boxes[0]!.top)} px, ${fullRows} full rows`,
  );
  expect(boxes[0]!.top).toBeLessThanOrEqual(300);
  expect(fullRows).toBeGreaterThanOrEqual(4);
});

test('check off: toast, strip updates, row leaves; undo restores it', async ({ page }, info) => {
  const m = messages(info.project.name);
  const strip = page.getByRole('region', { name: m.strip.label });
  // The first day button's numeral (the cell also shows the date, "Wed 23", so match it exactly).
  const wednesday = strip.locator('button[aria-pressed]').first().locator('.text-numeral');
  await expect(wednesday).toHaveText('3');

  await page.getByRole('checkbox', { name: 'Worksheet 5.2' }).check();
  await expect(page.getByText(m.toast.checkedOff, { exact: true })).toBeVisible();
  await expect(wednesday).toHaveText('2'); // strip reacts immediately
  await expect(page.getByRole('checkbox', { name: 'Worksheet 5.2' })).toHaveCount(0); // after the 600 ms pause

  await page.getByRole('button', { name: m.common.undo }).click();
  await expect(page.getByRole('checkbox', { name: 'Worksheet 5.2' })).not.toBeChecked();
  await expect(wednesday).toHaveText('3');
});

test('v5 hub: today is the selected day, group badges, "+ New" on desktop and the FAB on phones', async ({
  page,
}, info) => {
  const m = messages(info.project.name);
  const strip = page.getByRole('region', { name: m.strip.label });
  await expect(strip.locator('button[aria-pressed]').first()).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  // "All" is the first subject chip and selected by default.
  const chips = page.getByRole('group', { name: m.filters.subjects }).getByRole('button');
  await expect(chips.first()).toHaveText(m.filters.all);
  await expect(chips.first()).toHaveAttribute('aria-pressed', 'true');
  // Phones show the numeral only; "due" is desktop-only.
  const unit = strip.getByText(m.strip.due, { exact: true }).first();
  if (info.project.name.startsWith('mobile')) await expect(unit).toBeHidden();
  else await expect(unit).toBeVisible();
  // Group header: title + count badge, read as "Today 3 items" (not the aside's "Today's plan").
  await expect(page.locator('#group-today')).toContainText(m.hub.groups.today);
  await expect(page.locator('#group-today')).toContainText('3');
  // One "New task" control per layout: the FAB on phones, the band button on desktop.
  await expect(page.getByRole('button', { name: m.hub.fab })).toHaveCount(1);
  const fab = page.getByRole('button', { name: m.hub.fab });
  if (info.project.name.startsWith('desktop')) await expect(fab).toContainText(m.hub.new);
  // No per-row workload meter.
  await expect(page.getByRole('meter')).toHaveCount(0);
});

test('show completed reveals dimmed done items, including earlier ones', async ({ page }, info) => {
  const m = messages(info.project.name);
  await expect(page.getByRole('checkbox', { name: 'Problem set 4' })).toHaveCount(0);
  await page.getByRole('button', { name: m.hub.showCompleted.replace('{count}', '3') }).click();
  await expect(page).toHaveURL(/completed=1/);
  await expect(page.getByRole('checkbox', { name: 'Problem set 4' })).toBeChecked();
  await expect(page.getByRole('heading', { name: m.hub.groups.earlier })).toBeVisible();
});

test('personal task: add, edit, delete with undo', async ({ page }, info) => {
  const m = messages(info.project.name);
  await page.getByRole('button', { name: m.hub.fab }).click();
  const dialog = page.getByRole('dialog', { name: m.task.new });
  await dialog.getByRole('button', { name: m.task.add }).click();
  await expect(dialog.getByText(m.task.titleRequired)).toBeVisible(); // inline validation
  await dialog.getByLabel(m.task.title).fill('Buy pens');
  await dialog.getByRole('button', { name: m.task.add }).click();
  await expect(page.getByText(m.toast.taskAdded, { exact: true })).toBeVisible();
  await expect(page.getByRole('checkbox', { name: 'Buy pens' })).toBeVisible();

  await page.getByRole('button', { name: /Buy pens/ }).click();
  const edit = page.getByRole('dialog', { name: m.task.edit });
  await edit.getByLabel(m.task.title).fill('Buy blue pens');
  await edit.getByRole('button', { name: m.task.save }).click();
  await expect(page.getByRole('checkbox', { name: 'Buy blue pens' })).toBeVisible();

  await page.getByRole('button', { name: /Buy blue pens/ }).click();
  await page
    .getByRole('dialog', { name: m.task.edit })
    .getByRole('button', { name: m.task.delete })
    .click();
  await expect(page.getByRole('checkbox', { name: 'Buy blue pens' })).toHaveCount(0);
  // Two toasts are stacked (Saved, Deleted); undo the newest.
  await page.getByRole('button', { name: m.common.undo }).last().click();
  await expect(page.getByRole('checkbox', { name: 'Buy blue pens' })).toBeVisible();
});

test('filters live in the URL and survive a reload', async ({ page }, info) => {
  const m = messages(info.project.name);
  await page
    .getByRole('group', { name: m.filters.subjects })
    .getByRole('button', { name: 'Math' })
    .click();
  await expect(page).toHaveURL(/subject=s-math/);
  await expect(page.getByRole('checkbox', { name: 'Worksheet 5.2' })).toBeVisible();
  await expect(page.getByRole('checkbox', { name: 'Lab report: titration' })).toHaveCount(0);

  await page.reload();
  await expect(page.getByRole('checkbox', { name: 'Worksheet 5.2' })).toBeVisible();
  await expect(page.getByRole('checkbox', { name: 'Lab report: titration' })).toHaveCount(0);

  await page.getByRole('button', { name: m.filters.open }).click();
  await page
    .getByRole('dialog', { name: m.filters.label })
    .getByRole('button', { name: m.filters.clearAll })
    .click();
  await expect(page).not.toHaveURL(/subject=/);
  await expect(page.getByRole('checkbox', { name: 'Lab report: titration' })).toBeVisible();
});

test('privacy: the hub never shows who else completed anything', async ({ page }) => {
  const seed = createSeed(NOW);
  const others = Object.values(seed.users).filter((u) => u.id !== DEMO_USER_ID);
  const text = await page.locator('body').innerText();
  for (const u of others) expect(text).not.toContain(u.fullName);
  // Class progress numbers aren't on rows either: only the drawer shows "x of y".
  expect(text).not.toMatch(/\d+ of \d+|\d+ จาก \d+/);
});

test('notices: each can be dismissed for this user; the sheet still lists it', async ({
  page,
}, info) => {
  const m = messages(info.project.name);
  // Students can't edit notices; only the class's teachers and managers (item.edit).
  await expect(page.getByRole('button', { name: m.notices.edit.split('{')[0] })).toHaveCount(0);
  if (info.project.name.startsWith('mobile')) {
    await page.getByRole('button', { name: /No lab tomorrow/ }).click();
    const sheet = page.getByRole('dialog', { name: m.notices.title });
    await sheet.getByRole('button', { name: m.notices.dismiss }).first().click();
    await expect(sheet.getByText(m.notices.dismissed)).toBeVisible();
  } else {
    const card = page.getByRole('listitem').filter({ hasText: 'No lab tomorrow' });
    await card.getByRole('button', { name: m.notices.dismiss }).click();
    await expect(page.getByText('No lab tomorrow').filter({ visible: true })).toHaveCount(0);
  }
});

test('filtered-empty state offers to clear the filters', async ({ page }, info) => {
  const m = messages(info.project.name);
  await page.goto('/dashboard?q=zzzqqq');
  await expect(page.getByText(m.hub.empty.filtered)).toBeVisible();
  await page.getByRole('button', { name: m.hub.empty.clearFilters }).click();
  await expect(rows(page).first()).toBeVisible();
});

test('desktop: the mouse wheel and the edge arrows reach hidden subject chips', async ({
  page,
}, info) => {
  test.skip(!info.project.name.startsWith('desktop'), 'mouse only');
  const row = page.getByRole('group', { name: messages(info.project.name).filters.subjects });
  const left = () => row.evaluate((e) => e.scrollLeft);
  await row.hover();
  await page.mouse.wheel(0, 200);
  await expect.poll(left).toBeGreaterThan(0);
  await row.evaluate((e) => (e.scrollLeft = 0));
  await page.locator('[role="group"] + button, [role="group"] ~ button').last().click();
  await expect.poll(left).toBeGreaterThan(0);
});
