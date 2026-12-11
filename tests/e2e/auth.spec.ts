// Access flow: sign-in first, then the class code; teacher first run; route guards.
import { expect, test } from '@playwright/test';
import { messages, SIGNED_OUT, signInWithGoogle } from './helpers';

test.describe('signed out', () => {
  test.use(SIGNED_OUT);

  test('the guard sends /dashboard/** to sign-in and returns after it', async ({
    page,
  }, info) => {
    await page.goto('/dashboard/class');
    await expect(page).toHaveURL(/\/login\?next=%2Fdashboard%2Fclass$/);
    await signInWithGoogle(page, info, 'peter.par@student.sk.ac.th');
    await expect(page).toHaveURL(/\/dashboard\/class$/);
  });

  test('a personal Gmail gets the wrong-account state', async ({ page }, info) => {
    const m = messages(info);
    await page.goto('/login');
    await signInWithGoogle(page, info, 'peterp.2009@gmail.com');
    await expect(
      page.getByRole('alert').filter({ visible: true, hasText: 'peterp.2009@gmail.com' }),
    ).toBeVisible();
    await expect(
      page.getByRole('button', { name: m.auth.tryAnother }).filter({ visible: true }),
    ).toBeVisible();
    await expect(page).toHaveURL(/\/login$/);
  });

  test('sign in first: an account already in a class skips the code', async ({
    page,
  }, info) => {
    const m = messages(info);
    await page.goto('/join');
    await expect(page).toHaveURL(/\/login\?next=%2Fjoin$/);
    await expect(page.getByLabel(m.join.codeLabel)).toHaveCount(0); // no code on sign-in
    await signInWithGoogle(page, info, 'peter.par@student.sk.ac.th');
    await expect(page).toHaveURL(/\/dashboard$/);
  });

  test('code entry: typing, paste with a dash, look-alikes, invalid code', async ({
    page,
  }, info) => {
    const m = messages(info);
    await page.goto('/login');
    await signInWithGoogle(page, info, 'harry.pot@student.sk.ac.th');
    await expect(page).toHaveURL(/\/onboarding$/);
    const code = page.getByLabel(m.join.codeLabel);
    await code.pressSequentially('k7q');
    await expect(code).toHaveValue('K7Q');
    await code.press('Backspace');
    await expect(code).toHaveValue('K7');
    await code.pressSequentially('O'); // look-alike: rejected, with the warning
    await expect(code).toHaveValue('K7');
    await expect(page.getByText(m.join.lookAlikeWarning)).toBeVisible();
    await code.fill('k7q-4mz'); // a pasted code with a dash and lowercase
    await expect(code).toHaveValue('K7Q4MZ');
    await expect(page.getByRole('alert').filter({ hasText: 'K7Q 4MZ' })).toBeVisible();
    await page.getByRole('button', { name: m.join.clear }).click();
    await expect(code).toHaveValue('');
  });

  test('a class link keeps its code through sign-in, then the "You joined" toast', async ({
    page,
  }, info) => {
    const m = messages(info);
    await page.goto('/join?code=B6ZW2P');
    await expect(page).toHaveURL(/\/login\?next=%2Fjoin%3Fcode%3DB6ZW2P$/);
    await signInWithGoogle(page, info, 'harry.pot@student.sk.ac.th');
    await expect(page).toHaveURL(/\/join\?code=B6ZW2P$/);
    await expect(page.getByRole('heading', { name: m.join.foundTitle })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Science Club' })).toContainText('Ms. Frizzle');
    await page.getByRole('button', { name: m.join.join }).click();
    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(page.getByRole('region', { name: m.toast.region })).toContainText('Science Club');
    // Reminders are off, so the hub asks once (not the toast); turning them on answers it.
    const ask = page.getByText(m.join.remindersAsk, { exact: true });
    await expect(ask).toBeVisible();
    await page.getByRole('button', { name: m.join.turnOn }).click();
    await expect(ask).toBeHidden();
  });

  test('a new account with no class lands on onboarding', async ({ page }, info) => {
    const m = messages(info);
    await page.goto('/login');
    await signInWithGoogle(page, info, 'harry.pot@student.sk.ac.th');
    await expect(page).toHaveURL(/\/onboarding$/);
    await expect(page.getByRole('heading', { name: m.join.title })).toBeVisible();
    await page.goto('/dashboard');
    await expect(page).toHaveURL(/\/onboarding$/);
  });

  test('teacher first run: create a class and get its code', async ({ page }, info) => {
    const m = messages(info);
    const o = m.onboarding;
    await page.goto('/login');
    await signInWithGoogle(page, info, 'eikichi.o@sk.ac.th');
    await expect(page).toHaveURL(/\/onboarding$/);
    await page.getByRole('button', { name: new RegExp(o.create) }).click();
    await page.getByRole('button', { name: o.createSubmit }).click();
    await expect(page.getByText(o.classNameError)).toBeVisible(); // name is required
    await page.getByLabel(o.className).fill('Grade 11, Section C');
    await page.getByRole('button', { name: o.subjects.coreMath, exact: true }).click();
    await page.getByRole('button', { name: o.subjects.thai, exact: true }).click();
    await page.getByRole('button', { name: o.createSubmit }).click();
    await expect(page.getByRole('heading', { name: o.readyTitle })).toBeVisible();
    await expect(page.getByText(/^[A-HJKMNP-Z2-9]{3} [A-HJKMNP-Z2-9]{3}$/)).toBeVisible();
    await expect(page.getByRole('button', { name: o.copy })).toBeVisible();
    await expect(page.getByRole('button', { name: o.share, exact: true })).toBeVisible();
    await page.getByRole('button', { name: o.goOverview }).click();
    await expect(page).toHaveURL(/\/dashboard$/);
  });

  test('a staff account entering a code sends a co-teacher request', async ({
    page,
  }, info) => {
    const m = messages(info);
    await page.goto('/login');
    await signInWithGoogle(page, info, 'eikichi.o@sk.ac.th');
    await page.getByRole('button', { name: new RegExp(m.onboarding.joinCoTeacher) }).click();
    await page.getByLabel(m.join.codeLabel).fill('K7Q4MX');
    await page.getByRole('button', { name: m.join.requestJoin }).click();
    await expect(page.getByRole('heading', { name: m.join.requestedTitle })).toBeVisible();
    await page.getByRole('button', { name: m.join.done }).click();
    await expect(page.getByText(m.onboarding.pendingTitle)).toBeVisible();
  });
});

test('signed in: /login goes forward, and a class you are in says so', async ({
  page,
}, info) => {
  const m = messages(info);
  await page.goto('/login');
  await expect(page).toHaveURL(/\/dashboard$/);
  await page.goto('/join?code=K7Q4MX');
  await page.getByRole('button', { name: m.join.join }).click();
  await expect(page.getByRole('heading', { name: m.join.alreadyTitle })).toBeVisible();
});
