import { expect, test } from '@playwright/test';
import { messages } from './helpers';

const langOf = (project: string) => (project.endsWith('-th') ? 'th' : 'en');

test('the front page opens the hub for a signed-in user, in the browser language, with no horizontal scroll', async ({
  page,
}, info) => {
  const errors: string[] = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  const { open, menu } = messages(info).landing.nav;
  // Phones: "Open dashboard" is the menu's first item.
  if (info.project.name.startsWith('mobile'))
    await page.getByRole('button', { name: menu }).click();
  await page.getByRole('link', { name: open, exact: true }).filter({ visible: true }).click();
  // The front page doesn't load the app's code, so this click loads it all: ~1.3 s on a laptop's
  // dev server (the server answers in under 0.1 s), past the default 5 s on CI's 2-CPU runner.
  await expect(page).toHaveURL(/\/dashboard$/, { timeout: 15_000 });
  await expect(page.locator('html')).toHaveAttribute('lang', langOf(info.project.name));
  await expect(page.getByRole('checkbox').first()).toBeVisible(); // the seeded hub rendered
  const overflows = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth,
  );
  expect(overflows).toBe(false);
  expect(errors).toEqual([]); // includes hydration mismatches
});

test('applies the persisted mode and theme before paint', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      'myskhw:v1',
      JSON.stringify({
        state: { settings: { theme: 'dark', darkTheme: 'plum-night' } },
        version: 7,
      }),
    );
  });
  // Record the attributes the moment <body> exists, i.e. before first paint and before React runs.
  await page.addInitScript(() => {
    new MutationObserver((_, obs) => {
      if (document.body) {
        (window as unknown as { __firstPaint: string }).__firstPaint =
          `${document.documentElement.dataset.theme}/${document.documentElement.dataset.palette}`;
        obs.disconnect();
      }
    }).observe(document, { childList: true, subtree: true });
  });
  await page.goto('/dashboard');
  expect(
    await page.evaluate(() => (window as unknown as { __firstPaint: string }).__firstPaint),
  ).toBe('dark/plum-night');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(page.locator('html')).toHaveAttribute('data-palette', 'plum-night');
});

test('uses the saved language cookie over the browser language', async ({
  page,
  context,
}, info) => {
  const other = langOf(info.project.name) === 'en' ? 'th' : 'en';
  await context.addCookies([{ name: 'myskhw-locale', value: other, url: 'http://localhost:3200' }]);
  await page.goto('/dashboard');
  await expect(page.locator('html')).toHaveAttribute('lang', other);
});
