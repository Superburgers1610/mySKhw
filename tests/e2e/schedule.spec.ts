// Calendar and Timetable: month grid and day list; the Timetable tab with the Now period, and
// timetable, bell and weekend editing for managers only.
import { expect, test } from '@playwright/test';
import { actAs, messages } from './helpers';

const NOW = new Date('2026-09-23T10:00:00+07:00');
const phone = (name: string) => name.startsWith('mobile');

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(NOW);
});

test('month: tapping a day lists its items; phones keep the month until its button folds it', async ({
  page,
}, info) => {
  const m = messages(info).schedule;
  await page.goto('/dashboard/schedule');
  const friday = page.getByRole('button', { name: new RegExp(`${m.heavyDay}$`) }).first();
  await friday.click();
  await expect(page.locator('#day-title')).toContainText('25');
  await expect(page.getByRole('button', { name: /Unit 3 test/ }).first()).toBeVisible();
  if (phone(info.project.name)) {
    // Picking a day keeps the month open; only the toggle folds it to that week and back.
    await expect(page.getByRole('button', { name: m.showWeek })).toBeVisible();
    await page.getByRole('button', { name: m.showWeek }).click();
    await expect(page.getByRole('button', { name: m.showMonth })).toBeVisible();
  } else {
    await expect(page.getByRole('heading', { name: m.classesThatDay })).toBeVisible();
  }
});

test('month: check off from the day list with an undo toast', async ({ page }, info) => {
  const all = messages(info);
  await page.goto('/dashboard/schedule');
  const box = page.getByRole('checkbox', { name: 'Worksheet 5.2' });
  await box.click();
  await expect(box).toBeChecked();
  const toasts = page.getByRole('region', { name: all.toast.region });
  await toasts.getByRole('button', { name: all.common.undo }).click();
  await expect(box).not.toBeChecked();
});

test('timetable: its own tab, the Now period and due badges', async ({ page }, info) => {
  const m = messages(info);
  await page.goto('/dashboard');
  await page
    .getByRole('navigation', { name: m.common.mainNav })
    .filter({ visible: true })
    .getByRole('link', { name: m.nav.timetable })
    .click();
  await expect(page).toHaveURL(/\/dashboard\/timetable$/);
  await expect(page.getByText(m.schedule.now, { exact: true }).first()).toBeVisible();
  await expect(page.getByText(m.schedule.due.replace('{count}', '1')).first()).toBeVisible();
  // Links to the Schedule's timetable view forward to the tab.
  await page.goto('/dashboard/timetable');
  await expect(page).toHaveURL(/\/dashboard\/timetable$/);
});

test('timetable: a period with work due opens it (one item: its drawer; more: a list)', async ({
  page,
}, info) => {
  const m = messages(info);
  const due = (n: number) => new RegExp(`Chemistry.*${m.schedule.due.replace('{count}', `${n}`)}`);
  // Wednesday's period 2 is Chemistry, with the lab report due today.
  await page.goto('/dashboard/timetable');
  await page.getByRole('button', { name: due(1) }).click();
  await expect(page).toHaveURL(/item=a-lab-report/);
  await expect(page.getByRole('heading', { name: 'Lab report: titration' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page).not.toHaveURL(/item=/);

  // A second Chemistry item due today: the period lists both.
  await actAs(page, info, 'STUDENT_MANAGER');
  await page.getByRole('button', { name: m.hub.fab }).click();
  const form = page.getByRole('dialog', { name: m.form.newClass });
  await form.getByLabel(m.task.title).fill('Pre-lab quiz');
  await form.getByRole('radio', { name: 'Chemistry', exact: true }).click();
  await form.getByRole('radio', { name: m.due.today, exact: true }).click();
  await form.getByRole('button', { name: m.form.post }).click();
  await expect(form).toHaveCount(0);
  await page.goto('/dashboard/timetable');
  await page.getByRole('button', { name: due(2) }).click();
  const weekday = info.project.name.endsWith('-th') ? 'วันพุธ' : 'Wednesday';
  const list = page.getByRole('dialog', {
    name: m.schedule.slot.title.replace('{n}', '2').replace('{day}', weekday),
  });
  await expect(list.getByRole('button', { name: /Lab report: titration/ })).toBeVisible();
  await list.getByRole('button', { name: /Pre-lab quiz/ }).click();
  await expect(page.getByRole('heading', { name: 'Pre-lab quiz' })).toBeVisible();
});

test('students can’t edit the timetable; managers edit a period, bells and weekends', async ({
  page,
}, info) => {
  const m = messages(info).schedule;
  await page.goto('/dashboard/timetable');
  await expect(page.getByRole('button', { name: m.edit, exact: true })).toHaveCount(0);

  await actAs(page, info, 'STUDENT_MANAGER');
  await page.goto('/dashboard/timetable');
  await page.getByRole('button', { name: m.edit, exact: true }).click();
  // Period 5 on Tuesday is free in the seed (Tuesday's lunch is period 4). Give it
  // Art in the Art room. Phones pick Tuesday in the band first; desktop shows the week grid.
  const phone = info.project.name.startsWith('mobile');
  const weekday = info.project.name.endsWith('-th') ? 'วันอังคาร' : 'Tuesday';
  const days = page.getByRole('group', { name: m.dayCol });
  if (phone) await days.getByRole('button', { name: weekday, exact: true }).click();
  const period5 = page.getByRole('button', {
    name: m.slot.title.replace('{n}', '5').replace('{day}', weekday),
  });
  await period5.click();
  const sheet = page.getByRole('dialog');
  await sheet.getByLabel(m.slot.subject).selectOption({ label: 'Art' });
  await sheet.getByRole('button', { name: m.slot.save }).click();
  await expect(page.getByText(m.saved)).toBeVisible();

  // A short day (today is offered first): the note names it, and the regular bell times stay.
  const note = page.getByText(m.short.note.split('{')[0]!);
  await expect(note).toHaveCount(0);
  await page.getByRole('button', { name: m.short.open, exact: true }).click();
  const short = page.getByRole('dialog', { name: m.short.open });
  await short.getByRole('button', { name: m.short.add }).click();
  await expect(short.getByRole('listitem')).toHaveCount(1);
  await expect(short.getByRole('button', { name: m.short.add })).toBeDisabled();
  await page.keyboard.press('Escape');
  if (phone) await days.getByRole('button').nth(2).click(); // Wednesday, today
  await expect(note).toBeVisible();
  // At 10:00 a short day is in period 3 (09:50), a regular one in period 2.
  await expect(
    page.getByText(info.project.name.endsWith('-th') ? '09:50' : /^9:50/).first(),
  ).toBeVisible();

  await page.getByRole('button', { name: m.bells.open }).click();
  const bells = page.getByRole('dialog', { name: m.bells.title });
  const end1 = bells.getByLabel(m.bells.end).first();
  await expect(end1).toHaveValue('09:20');
  await end1.fill('09:30'); // now overlaps period 2 (09:20)
  await expect(bells.getByText(m.bells.overlap)).toBeVisible();
  await expect(bells.getByRole('button', { name: m.bells.save })).toBeDisabled();
  await end1.fill('09:20');
  // The seed has 9 periods; one more makes 10, the most a day has.
  await bells.getByRole('button', { name: m.bells.add }).click();
  await expect(bells.getByRole('button', { name: m.bells.add })).toHaveCount(0);
  await expect(bells.getByText(m.bells.max.replace('{n}', '10'))).toBeVisible();
  await bells.getByRole('switch', { name: m.bells.includeSaturday }).click();
  await bells.getByRole('button', { name: m.bells.save }).click();
  // Mon–Sat: six weekdays in the phone's picker, six rows in the grid.
  if (phone) await expect(days.getByRole('button')).toHaveCount(6);
  else await expect(page.locator('tbody th[scope="row"]')).toHaveCount(6);
});
