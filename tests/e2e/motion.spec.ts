// Motion: with reduced motion nothing moves, loops or hides and everything stays
// usable, on `/` and the hub; without JavaScript the front page is complete; with full motion the
// front page's sections play once as they scroll in, end fully visible, and nothing keeps running
// except the hero's waves (a WebGL frame loop, not a CSS animation).
import { expect, test, type Page } from '@playwright/test';
import { SIGNED_OUT, messages } from './helpers';

/** Waits for the hero's CSS entrance and the button's shine (about 2.1 s), and the waves' fade. */
async function settle(page: Page) {
  await page.locator('.hero-waves[data-live] canvas').waitFor({ state: 'attached' });
  await page.waitForTimeout(2500);
}

/**
 * Every element the front page animates is fully opaque (the waves' canvas rests at 55% by design).
 */
async function allVisible(page: Page) {
  const hidden = await page
    .locator('[data-motion], [data-motion] > *, .hero-after, h1, h2, section')
    .evaluateAll((els) =>
      els
        .filter((el) => !el.hasAttribute('data-glow') && el.tagName !== 'CANVAS')
        .filter((el) => Number(getComputedStyle(el).opacity) < 1)
        .map((el) => el.outerHTML.slice(0, 80)),
    );
  expect(hidden).toEqual([]);
}

/**
 * No animation keeps running (loops, shimmer, scroll-linked tweens). Reduced motion still allows
 * fades up to 120 ms, so wait those out first.
 */
async function nothingRunning(page: Page) {
  await page.waitForTimeout(400);
  const running = await page.evaluate(() =>
    document
      .getAnimations()
      .filter((a) => a.playState === 'running')
      .map(
        (a) =>
          `${(a as CSSAnimation).animationName ?? a.constructor.name} on ${(a.effect as KeyframeEffect | null)?.target?.className ?? '?'}`,
      ),
  );
  expect(running).toEqual([]);
}

/** Scrolls the whole page in steps, letting each section's reveal play. */
async function scrollThrough(page: Page) {
  for (const y of [900, 1800, 2700, 3600, 4500, 5400, 99999]) {
    await page.evaluate((y) => window.scrollTo(0, y), y);
    await page.waitForTimeout(250);
  }
  await page.waitForTimeout(1500);
}

test.describe('reduced motion', () => {
  test.use({ reducedMotion: 'reduce' });

  test.describe('front page', () => {
    test.use(SIGNED_OUT);

    test('nothing moves, loops or hides', async ({ page }, info) => {
      const m = messages(info);
      await page.goto('/');
      await allVisible(page);
      await nothingRunning(page);
      await scrollThrough(page);
      await allVisible(page);
      await nothingRunning(page);
      const cards = page.locator('[data-motion="steps"] > li');
      expect(await cards.evaluateAll((els) => els.map((el) => el.style.transform))).toEqual([
        '',
        '',
        '',
      ]);
      expect(await page.locator('.pin-spacer').count()).toBe(0);
      // The waves are the still image, drawn once (no WebGL loop).
      await expect(page.locator('.hero-waves[data-live] canvas')).toHaveCount(1);
      // The final button never sweeps.
      await expect(page.locator('[data-motion="cta"]')).not.toHaveClass(/shine-play/);
      await expect(page.getByRole('heading', { name: m.landing.cta.title })).toBeVisible();
    });
  });

  test('hub: no band drift, no loops, check-off still works', async ({ page }, info) => {
    const m = messages(info);
    await page.goto('/dashboard');
    const row = page.getByRole('checkbox', { name: 'Worksheet 5.2' });
    await expect(row).toBeVisible();
    await nothingRunning(page);
    await page.evaluate(() => window.scrollTo(0, 300));
    await page.waitForTimeout(300);
    const drift = await page
      .locator('header.bg-band > div')
      .first()
      .evaluate((el) => (el as HTMLElement).style.transform);
    expect(drift === '' || drift === 'none').toBe(true);
    await page.evaluate(() => window.scrollTo(0, 0));
    await row.check();
    await expect(page.getByText(m.toast.checkedOff, { exact: true })).toBeVisible();
    await expect(row).toBeHidden();
  });
});

test.describe('front page without JavaScript', () => {
  test.use({ ...SIGNED_OUT, javaScriptEnabled: false });

  test('everything is there and visible', async ({ page }, info) => {
    const m = messages(info).landing;
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    expect(await page.evaluate(() => document.documentElement.className)).not.toContain(
      'js-motion',
    );
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(m.hero.title);
    await allVisible(page);
    for (const id of [
      'how-title',
      'heavy-title',
      'teachers-title',
      'fits-title',
      'faq-title',
      'cta-title',
    ])
      await expect(page.locator(`#${id}`)).toBeVisible();
  });
});

test.describe('full motion', () => {
  test.use(SIGNED_OUT);

  test('sections play once and end visible; the nav gets its edge; the CTA shines', async ({
    page,
  }) => {
    await page.goto('/');
    await settle(page);
    // The hero is in place and nothing loops on first view.
    await allVisible(page);
    await nothingRunning(page);
    const nav = page.locator('[data-motion="nav"]');
    await expect(nav).not.toHaveAttribute('data-solid');
    await page.evaluate(() => window.scrollTo(0, 200));
    await expect(nav).toHaveAttribute('data-solid', '');
    await scrollThrough(page);
    // Everything revealed ends fully visible and at rest; nothing pins.
    await allVisible(page);
    await nothingRunning(page);
    expect(await page.locator('.pin-spacer').count()).toBe(0);
    // The final button's light sweeps once as it scrolls in.
    await expect(page.locator('[data-motion="cta"]')).toHaveClass(/shine-play/);
  });
});
