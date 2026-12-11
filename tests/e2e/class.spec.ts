// Class page: what each role sees and can do.
import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { actAs, messages, type SimRole } from './helpers';

const NOW = new Date('2026-09-23T10:00:00+07:00');
test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(NOW);
});

async function open(page: Page, info: TestInfo, role: SimRole) {
  if (role !== 'STUDENT') await actAs(page, info, role);
  await page.goto('/dashboard/class');
  await expect(
    page.getByRole('heading', { name: messages(info).classPage.subjects }),
  ).toBeVisible();
}
/** A member's actions: the row's "⋯" menu, at every width. */
async function memberAction(page: Page, info: TestInfo, name: string, action: string) {
  const c = messages(info).classPage;
  await page.getByRole('button', { name: c.options.replace('{name}', name) }).click();
  await page.getByRole('menuitem', { name: action }).click();
}

// Visible controls by role: [label, roles that see it].
const CONTROLS: [(c: ReturnType<typeof messages>['classPage']) => string, SimRole[]][] = [
  [(c) => c.add, ['STUDENT_MANAGER', 'CO_TEACHER', 'OWNER']], // subjects
  [(c) => c.addCoTeacher, ['OWNER']],
  [(c) => c.newCode, ['OWNER']],
  [(c) => c.archive, ['OWNER']],
  [(c) => c.leave, ['STUDENT', 'STUDENT_MANAGER', 'CO_TEACHER']],
  [(c) => c.approve, ['OWNER']], // Mr. Gojo's co-teacher request
];

for (const role of ['STUDENT', 'STUDENT_MANAGER', 'CO_TEACHER', 'OWNER'] as SimRole[]) {
  test(`${role} sees only their controls`, async ({ page }, info) => {
    const c = messages(info).classPage;
    await open(page, info, role);
    for (const [label, roles] of CONTROLS) {
      const control = page
        .getByRole('button', { name: label(c), exact: true })
        .filter({ visible: true });
      if (roles.includes(role)) await expect(control.first()).toBeVisible();
      else await expect(control).toHaveCount(0);
    }
    // Promoting and removing students: co-teachers and the owner only.
    const promote = page.getByRole('button', { name: c.options.replace('{name}', 'Anya Forger') });
    if (role === 'CO_TEACHER' || role === 'OWNER') await expect(promote).toBeVisible();
    else await expect(promote).toHaveCount(0);
  });
}

test('owner: add a staff co-teacher, approve a request, make a manager, new code', async ({
  page,
}, info) => {
  const c = messages(info).classPage;
  await open(page, info, 'OWNER');
  await page.getByRole('button', { name: c.addCoTeacher, exact: true }).click();
  const sheet = page.getByRole('dialog', { name: c.addCoTeacherTitle });
  await sheet.getByLabel(c.schoolEmail).fill('hermione.gra@student.sk.ac.th');
  await expect(sheet.getByText(c.notStaff)).toBeVisible(); // students can't be added
  await sheet.getByLabel(c.schoolEmail).fill('eikichi.o@sk.ac.th');
  await expect(sheet.getByText(c.found)).toBeVisible();
  await sheet.getByRole('button', { name: c.addAs.replace('{name}', 'Mr. Onizuka') }).click();
  await expect(page.getByText('Mr. Onizuka', { exact: true })).toBeVisible();

  await page.getByRole('button', { name: c.approve, exact: true }).click();
  await expect(page.getByRole('button', { name: c.approve, exact: true })).toHaveCount(0);
  await expect(
    page.locator('section[aria-labelledby="members-h"]').getByText('Mr. Gojo', { exact: true }),
  ).toBeVisible();

  await memberAction(page, info, 'Anya Forger', c.makeManager);
  await expect(page.getByText(c.managerMade.replace('{name}', 'Anya Forger'))).toBeVisible();

  const code = page.getByText('K7Q 4MX').filter({ visible: true });
  await page.getByRole('button', { name: c.newCode }).filter({ visible: true }).click();
  await page
    .getByRole('dialog', { name: c.newCodeTitle })
    .getByRole('button', { name: c.newCode })
    .click();
  await expect(code).toHaveCount(0);
});

test('owner archives with a typed confirmation; the class leaves the list', async ({
  page,
}, info) => {
  const c = messages(info).classPage;
  await open(page, info, 'OWNER');
  await page.getByRole('button', { name: c.archive, exact: true }).click();
  const dialog = page.getByRole('dialog', {
    name: c.archiveTitle.replace('{name}', 'Grade 10, Section B'),
  });
  const confirm = dialog.getByRole('button', { name: c.archive });
  await expect(confirm).toBeDisabled();
  await dialog.getByLabel(c.typeName).fill('Grade 10, Section B');
  await confirm.click();
  // Alex still has Robotics Club, which is now the class in view.
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Robotics Club');
});

test('co-teacher removes a student; a student leaves the class', async ({ page }, info) => {
  const c = messages(info).classPage;
  await open(page, info, 'CO_TEACHER');
  await memberAction(page, info, 'Anya Forger', c.removeFromClass);
  await page
    .getByRole('dialog', { name: c.removeTitle.replace('{name}', 'Anya Forger') })
    .getByRole('button', { name: c.removeFromClass })
    .click();
  await expect(page.getByText(c.removed.replace('{name}', 'Anya Forger'))).toBeVisible();

  await page.goto('/dashboard');
  await actAs(page, info, 'STUDENT');
  await page.goto('/dashboard/class');
  await page.getByRole('button', { name: c.leave, exact: true }).click();
  await page
    .getByRole('dialog', { name: c.leaveTitle.replace('{name}', 'Grade 10, Section B') })
    .getByRole('button', { name: c.leave })
    .click();
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Robotics Club');
});

test('managers reorder subjects with the keyboard and add one', async ({ page }, info) => {
  const c = messages(info).classPage;
  await open(page, info, 'STUDENT_MANAGER');
  await page.getByRole('button', { name: c.reorder.replace('{name}', 'Math') }).press('ArrowDown');
  const names = page.locator('#subjects-h + div li, section[aria-labelledby="subjects-h"] li');
  await expect(names.nth(0)).toContainText('Physics');
  await expect(names.nth(1)).toContainText('Math');
  await page.getByRole('button', { name: c.add, exact: true }).click();
  const sheet = page.getByRole('dialog', { name: c.addSubject });
  await sheet.getByLabel(c.subjectName).fill('Thai');
  await sheet.getByRole('button', { name: c.addSubject }).click();
  await page.getByRole('button', { name: c.showAll.replace('{count}', '10') }).click();
  await expect(page.getByText('Thai', { exact: true })).toBeVisible();
});
