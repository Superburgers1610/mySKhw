// Quality pass: axe on every screen in light and dark, 320px with no sideways scroll (EN, TH and
// the pseudo-locale), keyboard focus never under the nav or FAB, and reduced motion.
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { SIGNED_OUT, actAs } from './helpers';

const NOW = new Date('2026-09-23T10:00:00+07:00');
const mobile = (info: TestInfo) => info.project.name.startsWith('mobile');
test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(NOW);
});

const SCREENS = [
  '/dashboard',
  '/dashboard/schedule',
  '/dashboard/schedule/plan?day=2026-09-24',
  '/dashboard/timetable',
  '/dashboard/class',
  '/settings',
  '/settings/appearance',
  '/settings/language',
  '/settings/notifications',
  '/settings/calendar',
  '/settings/install',
  '/settings/help',
  '/settings/privacy',
];

async function axe(page: Page) {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
    .analyze();
  return results.violations.map(
    (v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`,
  );
}
const overflows = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
async function settle(page: Page) {
  await page.waitForLoadState('networkidle');
  await expect(page.locator('main').first()).toBeVisible();
}

for (const scheme of ['light', 'dark'] as const)
  test(`every student screen passes axe (${scheme})`, async ({ page }) => {
    test.slow(); // every screen in one test: ~25 s alone, longer when the suite runs in parallel
    await page.emulateMedia({ colorScheme: scheme });
    const failures: string[] = [];
    for (const url of SCREENS) {
      await page.goto(url);
      await settle(page);
      for (const v of await axe(page)) failures.push(`${url} ${v}`);
    }
    expect(failures).toEqual([]);
  });

test('teacher screens pass axe (overview, students, roster)', async ({ page }, info) => {
  await actAs(page, info, 'OWNER');
  const failures: string[] = [];
  for (const url of ['/dashboard', '/dashboard?tab=students', '/dashboard?roster=a-lab-report']) {
    await page.goto(url);
    await settle(page);
    for (const v of await axe(page)) failures.push(`${url} ${v}`);
  }
  expect(failures).toEqual([]);
});

test.describe('signed out', () => {
  test.use(SIGNED_OUT);
  test('sign-in, join, terms and privacy pass axe and fit 320px', async ({ page }, info) => {
    if (mobile(info)) await page.setViewportSize({ width: 320, height: 640 });
    const failures: string[] = [];
    for (const url of ['/login', '/join', '/join?code=K7Q4MX', '/terms', '/privacy']) {
      await page.goto(url);
      await page.waitForLoadState('networkidle');
      for (const v of await axe(page)) failures.push(`${url} ${v}`);
      if (await overflows(page)) failures.push(`${url} scrolls sideways`);
    }
    expect(failures).toEqual([]);
  });
});

test('320px: no screen scrolls sideways, in this language and the pseudo-locale', async ({
  page,
  context,
}, info) => {
  test.skip(!mobile(info), 'phone width only');
  // Every screen twice (with and without the pseudo-locale) plus the teacher's, so it needs more time.
  test.slow();
  await page.setViewportSize({ width: 320, height: 640 });
  const failures: string[] = [];
  for (const pseudo of [false, true]) {
    if (pseudo)
      await context.addCookies([
        { name: 'myskhw-pseudo', value: '1', url: 'http://localhost:3200' },
      ]);
    for (const url of SCREENS) {
      await page.goto(url);
      await settle(page);
      if (await overflows(page)) failures.push(`${pseudo ? 'pseudo ' : ''}${url}`);
    }
  }
  await context.clearCookies({ name: 'myskhw-pseudo' });
  await actAs(page, info, 'OWNER');
  for (const url of ['/dashboard', '/dashboard?tab=students']) {
    await page.goto(url);
    await settle(page);
    if (await overflows(page)) failures.push(`teacher ${url}`);
  }
  expect(failures).toEqual([]);
});

test('keyboard focus is always visible and never under the nav or FAB (WCAG 2.4.11)', async ({
  page,
}, info) => {
  await page.goto('/dashboard');
  await settle(page);
  const problems: string[] = [];
  for (let i = 0; i < 40; i++) {
    await page.keyboard.press('Tab');
    const r = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement | null;
      if (!el || el === document.body) return null;
      const box = el.getBoundingClientRect();
      const inFixed = !!el.closest('nav, [class*="fixed"]');
      const style = getComputedStyle(el);
      // Anything fixed at the bottom (nav, FAB) covers this band of the screen.
      const covered = [...document.querySelectorAll<HTMLElement>('nav, button[class*="fixed"]')]
        .filter((f) => getComputedStyle(f).position === 'fixed' && f.offsetParent !== null)
        .some((f) => {
          const b = f.getBoundingClientRect();
          return (
            b.width > 0 &&
            box.bottom > b.top + 1 &&
            box.top < b.bottom &&
            box.right > b.left &&
            box.left < b.right
          );
        });
      return {
        name: el.getAttribute('aria-label') || el.textContent?.trim().slice(0, 30) || el.tagName,
        outline: style.outlineStyle !== 'none' || style.boxShadow !== 'none',
        offscreen: box.bottom <= 0 || box.top >= window.innerHeight,
        covered: covered && !inFixed,
      };
    });
    if (!r) continue;
    if (!r.outline) problems.push(`no focus ring: ${r.name}`);
    if (r.offscreen) problems.push(`off screen: ${r.name}`);
    if (r.covered) problems.push(`under nav/FAB: ${r.name}`);
  }
  expect(problems, info.project.name).toEqual([]);
});

test('reduced motion turns transitions off', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/dashboard');
  await settle(page);
  const duration = await page
    .locator('nav a')
    .first()
    .evaluate((el) => getComputedStyle(el).transitionDuration);
  expect(parseFloat(duration)).toBeLessThan(0.001);
});
