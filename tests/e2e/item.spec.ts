// Item detail and the create/edit form, per role. Runs in all four projects: phones get a bottom
// sheet, 1440 a docked panel. Labels come from the message files.
import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { actAs, messages } from './helpers';

const NOW = new Date('2026-09-23T10:00:00+07:00');
const desktop = (info: TestInfo) => info.project.name.startsWith('desktop');

async function openHub(page: Page) {
  // Not again after actAs (already here): page.clock runs performance.now() ahead of the real
  // document.timeline in each later page by the time since setFixedTime, and Motion starts its WAAPI
  // fades that late, so a deleted row could outlast toHaveCount(0) under load.
  if (new URL(page.url()).pathname !== '/dashboard') await page.goto('/dashboard');
  await expect(page.locator('section[aria-labelledby^="group-"] li').first()).toBeVisible();
}

/** The open item: a modal sheet on phones, the docked panel from 1280px. */
const drawer = (page: Page, info: TestInfo, title: string) =>
  desktop(info)
    ? page.getByRole('complementary', { name: messages(info).item.panel })
    : page.getByRole('dialog', { name: title });

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(NOW);
});

test('student: open, check off from the drawer, deep link, close', async ({ page }, info) => {
  const m = messages(info);
  await openHub(page);
  const row = page.getByRole('button', { name: /Lab report: titration/ });
  await row.click();
  await expect(page).toHaveURL(/item=a-lab-report/);
  const d = drawer(page, info, 'Lab report: titration');
  await expect(d.getByRole('heading', { name: 'Lab report: titration' })).toBeVisible();
  await expect(d.getByText(m.item.progress)).toBeVisible();
  // Students can't manage (can()): no Edit or Delete anywhere in the drawer.
  await expect(d.getByRole('button', { name: m.item.edit })).toHaveCount(0);
  await expect(d.getByRole('button', { name: m.item.delete })).toHaveCount(0);

  const close = async () => {
    if (desktop(info)) await d.getByRole('button', { name: m.common.close }).click();
    else await page.keyboard.press('Escape');
    await expect(page).not.toHaveURL(/item=/);
  };
  await close();
  await expect(row).toBeFocused(); // closing returns focus to the row that opened it

  // Browser back closes it too (the open item lives in the URL).
  await row.click();
  await expect(page).toHaveURL(/item=a-lab-report/);
  await page.goBack();
  await expect(page).not.toHaveURL(/item=/);
  await expect(d).toHaveCount(0);

  // Check off last: the row leaves the feed 600 ms later, so nothing may touch it after this.
  await row.click();
  await d.getByRole('button', { name: m.item.checkOff }).click();
  // The last open item due today says so instead.
  await expect(
    page.getByText(new RegExp(`^(${m.toast.checkedOff}|${m.toast.allDoneToday})$`)),
  ).toBeVisible();
  await expect(d.getByRole('button', { name: new RegExp(m.item.checkedOff) })).toBeVisible();
  await close();

  // Deep link: /dashboard?item=<id> opens the drawer.
  await page.goto('/dashboard?item=a-field-trip');
  const trip = drawer(page, info, 'Field trip');
  await expect(trip.getByRole('heading', { name: 'Field trip' })).toBeVisible();
  await expect(trip.getByText(m.item.where)).toBeVisible();
  await expect(trip.getByRole('button', { name: m.item.checkOff })).toHaveCount(0); // events have no check-off
});

test('personal due date: set, shows on the row, remove', async ({ page }, info) => {
  const m = messages(info);
  await openHub(page);
  await page.getByRole('button', { name: /Worksheet 5.2/ }).click();
  const d = drawer(page, info, 'Worksheet 5.2');
  await d.getByRole('button', { name: m.item.set, exact: true }).click();
  await d.getByLabel(m.item.yourDate).fill('2026-09-25');
  await d.getByRole('button', { name: m.item.save, exact: true }).click();
  await expect(page.getByText(m.toast.overrideSet)).toBeVisible();
  // The row moves to Friday's group and the strip follows: Wed 3 → 2, Fri 3 → 4.
  const cells = page
    .getByRole('region', { name: m.strip.label })
    .locator('button[aria-pressed] .text-numeral');
  await expect(cells.nth(0)).toHaveText('2');
  await expect(cells.nth(2)).toHaveText('4');
  await expect(
    page.locator('#day-2026-09-25').getByRole('button', { name: /Worksheet 5.2/ }),
  ).toBeVisible();

  await d.getByRole('button', { name: m.item.remove, exact: true }).click();
  await expect(d.getByText(m.item.notSet)).toBeVisible();
  await expect(cells.nth(0)).toHaveText('3');
});

test('student: + opens the personal form only, no class switch', async ({ page }, info) => {
  const m = messages(info);
  await openHub(page);
  await page.getByRole('button', { name: m.hub.fab }).click();
  const form = page.getByRole('dialog', { name: m.task.new });
  await expect(form).toBeVisible();
  await expect(form.getByRole('radiogroup', { name: m.form.kind })).toHaveCount(0);
  await expect(form.getByText(m.form.type, { exact: true })).toHaveCount(0);
});

test('manager: post, edit and delete a class item with undo', async ({ page }, info) => {
  const m = messages(info);
  await actAs(page, info, 'STUDENT_MANAGER');
  await openHub(page);

  await page.getByRole('button', { name: m.hub.fab }).click();
  const form = page.getByRole('dialog', { name: m.form.newClass });
  await expect(form.getByRole('radiogroup', { name: m.form.kind })).toBeVisible();
  await form.getByRole('button', { name: m.form.post }).click();
  await expect(form.getByText(m.task.titleRequired)).toBeVisible(); // inline validation
  await expect(form.getByText(m.form.subjectRequired)).toBeVisible();

  await form.getByLabel(m.task.title).fill('Unit 4 quiz');
  await form.getByRole('radio', { name: m.types.QUIZ, exact: true }).click();
  await form.getByRole('radio', { name: 'Biology', exact: true }).click();
  await form.getByRole('radio', { name: m.due.tomorrow, exact: true }).click();
  await form.getByRole('button', { name: m.form.post }).click();
  await expect(page.getByText(m.toast.posted.replace('{subject}', 'Biology'))).toBeVisible();

  await page
    .getByRole('main')
    .getByRole('button', { name: /Unit 4 quiz/ })
    .click();
  const d = drawer(page, info, 'Unit 4 quiz');
  await d.getByRole('button', { name: m.item.edit }).click();
  const edit = page.getByRole('dialog', { name: m.form.editClass });
  await edit.getByLabel(m.task.title).fill('Unit 4 test');
  await edit.getByRole('button', { name: m.task.save }).click();
  // The drawer's name follows the title, so look it up again.
  const renamed = drawer(page, info, 'Unit 4 test');
  await expect(renamed.getByRole('heading', { name: 'Unit 4 test' })).toBeVisible();

  await renamed.getByRole('button', { name: m.item.delete }).click();
  await page
    .getByRole('dialog', { name: m.item.deleteTitle.replace('{title}', 'Unit 4 test') })
    .getByRole('button', { name: m.item.delete })
    .click();
  await expect(page.getByText(m.toast.itemDeleted)).toBeVisible();
  await expect(page.getByRole('main').getByRole('button', { name: /Unit 4 test/ })).toHaveCount(0);
  // Two toasts are stacked (Posted, Deleted); undo the newest.
  await page.getByRole('button', { name: m.common.undo }).last().click();
  await expect(page.getByRole('main').getByRole('button', { name: /Unit 4 test/ })).toBeVisible();
});

test('manager: type defaults, announcements and "+ Add subject"', async ({ page }, info) => {
  const m = messages(info);
  await actAs(page, info, 'STUDENT_MANAGER');
  await openHub(page);
  await page.getByRole('button', { name: m.hub.fab }).click();
  const form = page.getByRole('dialog', { name: m.form.newClass });
  const time = form.getByLabel(m.form.time, { exact: true });
  await expect(time).toHaveValue('23:59');
  await form.getByRole('radio', { name: m.types.TEST, exact: true }).click();
  await expect(time).toHaveValue('08:00'); // tests happen in class

  // "+ Add subject": a new chip, selected.
  await form.getByRole('button', { name: m.form.addSubject }).click();
  await form.getByLabel(m.form.newSubject).fill('Health');
  await form.getByLabel(m.form.newSubject).press('Enter');
  await expect(form.getByRole('radio', { name: 'Health', exact: true })).toHaveAttribute(
    'aria-checked',
    'true',
  );

  // Announcement: "Show on", undated by default, no time, "Post announcement".
  await form.getByRole('radio', { name: m.types.ANNOUNCEMENT, exact: true }).click();
  await expect(form.getByText(m.form.showOn, { exact: true })).toBeVisible();
  await expect(form.getByRole('radio', { name: m.form.noDate })).toHaveAttribute(
    'aria-checked',
    'true',
  );
  await expect(form.getByLabel(m.form.time, { exact: true })).toHaveCount(0);
  await expect(form.getByRole('switch', { name: new RegExp(m.form.pin) })).toBeVisible();
  await form.getByLabel(m.task.title).fill('Bring a hat');
  await form.getByRole('button', { name: m.form.postAnnouncement }).click();
  // Announcements are pinned notices, not feed rows.
  await expect(page.getByText('Bring a hat').filter({ visible: true }).first()).toBeVisible();
  await expect(page.getByRole('button', { name: /^Bring a hat/ })).toHaveCount(0);
});

test('manager: closing a changed form asks before discarding', async ({ page }, info) => {
  const m = messages(info);
  await actAs(page, info, 'STUDENT_MANAGER');
  await openHub(page);
  await page.getByRole('button', { name: m.hub.fab }).click();
  const form = page.getByRole('dialog', { name: m.form.newClass });
  await form.getByLabel(m.task.title).fill('Half-written');
  await page.keyboard.press('Escape');
  const confirm = page.getByRole('dialog', { name: m.form.discardTitle });
  await confirm.getByRole('button', { name: m.form.discard }).click();
  await expect(form).toHaveCount(0);
});

for (const role of ['CO_TEACHER', 'OWNER'] as const)
  test(`${role}: no check-off and no personal date in the drawer, can edit`, async ({
    page,
  }, info) => {
    const m = messages(info);
    await actAs(page, info, role);
    // Teachers get the overview instead of the hub; the drawer still opens by deep link.
    await page.goto('/dashboard?item=a-lab-report');
    const d = drawer(page, info, 'Lab report: titration');
    await expect(d.getByText(m.item.progress)).toBeVisible();
    await expect(d.getByRole('button', { name: m.item.checkOff })).toHaveCount(0);
    await expect(d.getByText(m.item.yourDue)).toHaveCount(0);
    await expect(d.getByRole('button', { name: m.item.edit })).toBeVisible();
  });
