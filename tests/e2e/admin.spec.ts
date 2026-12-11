// School admin panel: who gets in, an empty class, placing people, class lists, the log.
import { expect, test } from '@playwright/test';
import { messages, SIGNED_OUT, signInWithGoogle } from './helpers';

const ADMIN = 'support.myskhw@gmail.com';

test.describe('school admin', () => {
  test.use(SIGNED_OUT);

  test('the support account creates a class, places people, pastes a list and sees the log', async ({
    page,
  }, info) => {
    const m = messages(info).admin;
    await page.goto('/login');
    await signInWithGoogle(page, info, ADMIN);
    await expect(page).toHaveURL(/\/admin$/);

    // An empty class, no owner yet.
    await page.getByRole('button', { name: m.classes.new }).click();
    const sheet = page.getByRole('dialog', { name: m.classes.new });
    await sheet.getByLabel(m.classes.name).fill('M.1/1');
    await sheet.getByLabel(m.classes.year).fill('2569');
    await sheet.getByRole('button', { name: m.classes.create }).click();
    await expect(page).toHaveURL(/\/admin\/class\?id=/);
    await expect(page.getByRole('heading', { name: 'M.1/1' })).toBeVisible();
    await expect(page.getByText(m.class.noMembers)).toBeVisible();

    // Someone without an account waits; someone with one is in at once; staff can't be students.
    const add = page.getByRole('region', { name: m.class.add });
    await add.getByLabel(m.class.email).fill('newkid@student.sk.ac.th');
    await add.getByRole('button', { name: m.class.place }).click();
    const waiting = page.getByRole('region', { name: m.class.waiting });
    await expect(waiting).toContainText('newkid@student.sk.ac.th');
    // A waiting person's role can change before they sign in.
    await waiting.getByLabel(m.class.role).selectOption('STUDENT_MANAGER');
    await expect(
      page.getByText(m.results.updated.replace('{email}', 'newkid@student.sk.ac.th')).first(),
    ).toBeVisible();
    await expect(waiting.getByLabel(m.class.role)).toHaveValue('STUDENT_MANAGER');
    await add.getByLabel(m.class.email).fill('peter.par@student.sk.ac.th');
    // Enter, since the "updated" toast above the nav may still cover the button.
    await add.getByLabel(m.class.email).press('Enter');
    const members = page.getByRole('region', { name: m.class.members });
    await expect(members).toContainText('peter.par@student.sk.ac.th');
    await add.getByLabel(m.class.email).fill('jennifer.h@sk.ac.th');
    await add.getByLabel(m.class.email).press('Enter');
    await expect(members).not.toContainText('jennifer.h@sk.ac.th');

    // A role change from the member's row.
    await members.getByLabel(m.class.role).selectOption('STUDENT_MANAGER');
    await expect(members.getByLabel(m.class.role)).toHaveValue('STUDENT_MANAGER');

    // Subjects, with the Class page's editor.
    const cp = messages(info).classPage;
    const subjects = page.locator('section[aria-labelledby="subjects-h"]');
    await subjects.getByRole('button', { name: cp.add }).click();
    const subjectSheet = page.getByRole('dialog', { name: cp.addSubject });
    await subjectSheet.getByLabel(cp.subjectName).fill('Robotics');
    await subjectSheet.getByLabel(cp.subjectRoom).fill('Lab 2');
    await subjectSheet.getByRole('button', { name: cp.addSubject }).click();
    await expect(subjects).toContainText('Robotics');
    await expect(subjects).toContainText('Lab 2');

    // The timetable, with the Timetable page's sheets: a new class has the default day.
    const sc = messages(info).schedule;
    const timetable = page.locator('section[aria-labelledby="timetable-h"]');
    await expect(timetable.locator('tbody tr')).toHaveCount(5);
    const period1 = new RegExp(`^${sc.slot.title.replace('{n}', '1').replace('{day}', '.+')}$`);
    await timetable.getByRole('button', { name: period1 }).first().click();
    const slotSheet = page.getByRole('dialog', { name: period1 });
    await slotSheet.getByLabel(sc.slot.subject).selectOption({ label: 'Robotics' });
    await slotSheet.getByRole('button', { name: sc.slot.save }).click();
    await expect(page.getByText(sc.saved).first()).toBeVisible();
    await expect(timetable.locator('tbody')).toContainText('Robotics');
    await timetable.getByRole('button', { name: sc.bells.open }).click();
    const bellSheet = page.getByRole('dialog', { name: sc.bells.title });
    await bellSheet.getByRole('switch', { name: sc.bells.includeSaturday }).click();
    await bellSheet.getByRole('button', { name: sc.bells.save }).click();
    await expect(timetable.locator('tbody tr')).toHaveCount(6);

    // A class list: one good line, one naming a class that doesn't exist.
    await page.getByRole('link', { name: m.nav.import }).click();
    await page
      .getByLabel(m.import.label)
      .fill(
        'Email,Class,Role\npeter.par@student.sk.ac.th, m.1/1, student\nsomeone@student.sk.ac.th, M.9/9\n',
      );
    await page.getByRole('button', { name: m.import.check }).click();
    await expect(page.getByText(m.import.problems.class)).toBeVisible();
    await page.getByRole('button', { name: /^(Place 1 person|เพิ่ม 1 คน)$/ }).click();
    await expect(
      page.getByText(m.results.updated.replace('{email}', 'peter.par@student.sk.ac.th')).first(),
    ).toBeVisible();

    // The log names what happened; it never shows completion figures.
    await page.getByRole('link', { name: m.nav.log }).click();
    await expect(page.getByText(/M\.1\/1/).first()).toBeVisible();
    await expect(
      page.getByText(m.log.actions.class_timetable.replace('{class}', 'M.1/1')).first(),
    ).toBeVisible();
    await expect(page.locator('main')).not.toContainText('%');
  });

  test('a student opening /admin gets the not-found page', async ({ page }, info) => {
    await page.goto('/login');
    await signInWithGoogle(page, info, 'peter.par@student.sk.ac.th');
    await expect(page).toHaveURL(/\/dashboard$/);
    await page.goto('/admin');
    await expect(page.getByRole('heading', { name: messages(info).notFound.title })).toBeVisible();
  });
});
