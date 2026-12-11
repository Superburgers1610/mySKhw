// Shell: band + overlapping sheet, floating nav, FAB 16px above the nav, toasts beside the FAB,
// and the floating desktop sidebar.
import { expect, test } from '@playwright/test';
import en from '../../messages/en.json';
import th from '../../messages/th.json';

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-09-23T10:00:00+07:00'));
  await page.goto('/dashboard');
  await expect(page.locator('section[aria-labelledby^="group-"] li').first()).toBeVisible();
});

test('phone: sheet overlaps the band, the dock floats, FAB and toasts clear it', async ({
  page,
}, info) => {
  test.skip(!info.project.name.startsWith('mobile'), 'phone shell only');
  const band = (await page.locator('header').first().boundingBox())!;
  const sheet = (await page.locator('main').locator('xpath=../..').boundingBox())!;
  expect(Math.round(band.y + band.height - sheet.y)).toBe(16);

  // The floating dock: 64px tall, 8px off the sides and the bottom. The short height keeps the
  // iPhone SE budget in Thai too.
  const nav = (await page.getByRole('navigation').first().boundingBox())!;
  expect([nav.x, nav.height]).toEqual([8, 64]);
  expect(nav.y + nav.height).toBe(page.viewportSize()!.height - 8);
  const m = info.project.name.endsWith('-th') ? th : en;
  const fab = (await page.getByRole('button', { name: m.hub.fab }).boundingBox())!;
  expect(Math.round(nav.y - (fab.y + fab.height))).toBe(16);

  await page.getByRole('checkbox').first().check();
  const toast = (await page.locator('section[aria-live="polite"]').boundingBox())!;
  // The toast sits in the + button's row, to its left, bottoms level.
  expect(toast.x + toast.width).toBeLessThanOrEqual(fab.x - 16 + 1);
  expect(Math.round(toast.y + toast.height)).toBe(Math.round(fab.y + fab.height));

  // Active tab: one aria-current link in the bottom nav.
  await expect(page.getByRole('navigation').first().locator('[aria-current="page"]')).toHaveCount(
    1,
  );
});

test('desktop: floating sidebar with the active item, band card at the top of main', async ({
  page,
}, info) => {
  test.skip(!info.project.name.startsWith('desktop'), 'desktop shell only');
  const sidebar = page.getByRole('navigation').first(); // the bottom nav is hidden ≥ 1024
  // A floating card: 16px from the window's left and bottom edges, its top level with the band card.
  const box = (await sidebar.boundingBox())!;
  expect([box.x, box.y, box.width]).toEqual([16, 24, 224]);
  expect(box.y + box.height).toBe(page.viewportSize()!.height - 16);
  await expect(sidebar.locator('[aria-current="page"]')).toHaveCount(1);
  // The user row at the bottom of the card opens Me.
  await expect(sidebar.locator('a[href="/settings"]')).toHaveCount(2); // Me, and the user row
  const band = (await page.locator('header').first().boundingBox())!;
  expect(band.x).toBe(272); // 32px from the card
  expect(band.y).toBe(24);
  // Band card and content are one block: the feed starts under the band's left edge, and at
  // 1440 (≥ 1280) the right column ends under its right edge. The feed fills what the column
  // leaves, so there is no gap between them.
  const main = (await page.locator('main').boundingBox())!;
  const aside = (await page.getByRole('complementary').boundingBox())!;
  expect(Math.abs(main.x - band.x)).toBeLessThanOrEqual(1);
  expect(aside.x - (main.x + main.width)).toBeLessThanOrEqual(24);
  expect(aside.width).toBeGreaterThanOrEqual(340);
  expect(Math.abs(band.x + band.width - (aside.x + aside.width))).toBeLessThanOrEqual(1);
});
