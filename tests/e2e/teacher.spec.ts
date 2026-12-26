// Teacher overview: tiles, Items with inline "not done" names, the roster,
// Students by most overdue, the class switcher, and the privacy check for students and managers.
import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { SIGNED_OUT, actAs, messages, openDevTool, signInWithGoogle } from './helpers';

const NOW = new Date('2026-09-23T10:00:00+07:00');
const desktop = (info: TestInfo) => info.project.name.startsWith('desktop');
const fill = (s: string, vars: Record<string, string | number>) =>
  Object.entries(vars).reduce((out, [k, v]) => out.replace(`{${k}}`, String(v)), s);
test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(NOW);
});

async function openOverview(page: Page, info: TestInfo) {
  await actAs(page, info, 'OWNER');
  await page.goto('/dashboard');
  await expect(
    page.getByRole('radiogroup', { name: messages(info).teacher.tabs.label }),
  ).toBeVisible();
}

test('the overview replaces the hub for teachers, with no checkboxes', async ({
  page,
}, info) => {
  const m = messages(info);
  await openOverview(page, info);
  await expect(page.getByText(m.teacher.tiles.due, { exact: true })).toBeVisible();
  await expect(page.getByText(m.teacher.tiles.done, { exact: true })).toBeVisible();
  await expect(page.getByRole('checkbox')).toHaveCount(0);
  await expect(page.getByRole('link', { name: m.nav.overview }).first()).toBeVisible();
  // Desktop: Notices and Coming up (events included) beside the overview, no plan card.
  if (!desktop(info)) return;
  await expect(page.getByRole('list', { name: m.hub.comingUp.label })).toBeVisible();
  // Teachers can edit a notice from the card: the item form opens on it.
  await page
    .getByRole('button', { name: fill(m.notices.edit, { title: 'No lab tomorrow' }) })
    .click();
  await expect(page.getByRole('dialog').getByRole('textbox').first()).toHaveValue(
    'No lab tomorrow',
  );
  // Deleting it there asks first, and removes it for the class.
  await page.getByRole('dialog').getByRole('button', { name: m.item.delete, exact: true }).click();
  await page
    .getByRole('dialog', { name: fill(m.item.deleteTitle, { title: 'No lab tomorrow' }) })
    .getByRole('button', { name: m.item.delete, exact: true })
    .click();
  await expect(page.getByText(m.toast.noticeDeleted)).toBeVisible();
  await expect(page.getByText('No lab tomorrow')).toHaveCount(0);
});

test('an item shows who has not done it, then the roster opens on Not yet', async ({
  page,
  context,
}, info) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const m = messages(info).teacher;
  await openOverview(page, info);
  const row = page.getByRole('button', { name: /Lab report: titration/ });
  await row.click();
  if (!desktop(info)) {
    await expect(row).toHaveAttribute('aria-expanded', 'true');
    await expect(page.getByText(fill(m.items.notDone, { count: 16 }))).toBeVisible();
    await expect(page.getByText(fill(m.items.more, { count: 8 }))).toBeVisible();
    await page.getByRole('button', { name: m.items.copyNames }).click();
    const copied = info.project.name.endsWith('-th') ? 'คัดลอก 16 ชื่อแล้ว' : '16 names copied';
    await expect(page.getByText(copied).first()).toBeVisible();
    await page.getByRole('button', { name: m.items.openRoster }).click();
  }
  await expect(page).toHaveURL(/roster=a-lab-report/);
  const roster = desktop(info)
    ? page.getByRole('complementary', { name: 'Lab report: titration' })
    : page.getByRole('dialog', { name: 'Lab report: titration' });
  await expect(
    roster.getByRole('radio', { name: fill(m.roster.notYet, { count: 16 }) }),
  ).toHaveAttribute('aria-checked', 'true');
  await roster.getByRole('radio', { name: fill(m.roster.done, { count: 12 }) }).click();
  await expect(roster.getByRole('button', { name: m.roster.copyDone })).toBeVisible();
  await roster.getByRole('button', { name: m.roster.byTime }).click();
  await expect(roster.getByText(m.roster.sortTime)).toBeVisible();
});

test('students behind opens the Students tab, most overdue first', async ({ page }, info) => {
  const m = messages(info).teacher;
  await openOverview(page, info);
  await page.getByRole('button', { name: new RegExp(m.tiles.behind) }).click();
  await expect(page).toHaveURL(/tab=students/);
  await expect(page.getByText(m.students.sorted)).toBeVisible();
  const badges = page.getByText(/overdue|ค้าง \d/);
  await expect(badges.first()).toBeVisible();
  await page.getByRole('button', { name: m.students.search }).click();
  await page.getByRole('searchbox', { name: m.students.search }).fill('zzzz');
  await expect(page.getByText(m.students.noMatch)).toBeVisible();
});

test.describe('a teacher with several classes', () => {
  test.use(SIGNED_OUT);
  test('switches class from the band or the sidebar', async ({ page }, info) => {
    const m = messages(info);
    await page.goto('/login');
    await signInWithGoogle(page, info, 'jennifer.h@sk.ac.th');
    await expect(page.getByRole('radiogroup', { name: m.teacher.tabs.label })).toBeVisible();
    if (desktop(info)) {
      await page.getByRole('button', { name: /Robotics Club/ }).click();
    } else {
      await page
        .getByRole('button', { name: new RegExp(fill(m.teacher.switchClass, { name: '.*' })) })
        .click();
      await page
        .getByRole('dialog')
        .getByRole('radio', { name: /Robotics Club/ })
        .click();
    }
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Robotics Club');
  });
});

for (const role of ['STUDENT', 'STUDENT_MANAGER'] as const)
  test(`${role}: no overview, no roster, no names from a roster link`, async ({
    page,
  }, info) => {
    const m = messages(info);
    if (role !== 'STUDENT') await actAs(page, info, role);
    await page.goto('/dashboard?roster=a-lab-report&tab=students');
    await expect(page.locator('section[aria-labelledby^="group-"] li').first()).toBeVisible();
    await expect(page.getByRole('radiogroup', { name: m.teacher.tabs.label })).toHaveCount(0);
    for (const name of ['Conan Edogawa', 'Wednesday Addams', 'Nobita Nobi'])
      await expect(page.getByText(name)).toHaveCount(0);
  });

test.describe('as a real teacher', () => {
  // Signed in, not the Role Simulator: its dev-only "Viewing as" chip narrows the band, and the
  // class name (two lines when it doesn't fit) would wrap where a teacher's never does.
  test.use(SIGNED_OUT);
  test('iPhone SE budget: first overview item ≤ 330 px', async ({ page }, info) => {
    test.skip(desktop(info), 'phone budget only');
    await page.goto('/login');
    await signInWithGoogle(page, info, 'jennifer.h@sk.ac.th');
    await expect(
      page.getByRole('radiogroup', { name: messages(info).teacher.tabs.label }),
    ).toBeVisible();
    const first = page
      .getByRole('button', { expanded: false })
      .filter({ hasText: /\d+\/\d+/ })
      .first();
    const box = await first.boundingBox();
    console.log(`${info.project.name}: first overview item at ${Math.round(box!.y)} px`);
    expect(box!.y).toBeLessThanOrEqual(330);
  });
});

test('progress updates live when a simulated student checks off', async ({ page }, info) => {
  await openOverview(page, info);
  const done = async () =>
    (await page.locator('main').innerText())
      .match(/(\d+)\/28/g)!
      .reduce((n, f) => n + Number(f.split('/')[0]), 0);
  const before = await done();
  const tool = await openDevTool(page, info);
  for (let i = 0; i < 3; i++)
    await tool.getByRole('button', { name: messages(info).dev.tool.sim.peerCheck }).click();
  await page.keyboard.press('Escape');
  await expect.poll(done).toBeGreaterThan(before);
});
