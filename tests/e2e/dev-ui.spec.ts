import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { messages } from './helpers';

// /dev/ui shows every primitive in a light and a dark theme; axe checks contrast and roles.
// contrast:check covers every theme's colors; axe runs on a sample with the most different bands
// (navy, black, pink, pale, school blue, white). Needs NEXT_PUBLIC_DEV_TOOLS=true (playwright.config).
const SAMPLE = [
  ['classic', 'graphite'],
  ['high-contrast', 'black'],
  ['school', 'school-dark'],
  ['butter', 'island'],
  ['cotton-candy', 'royal-blue'],
  ['cloud', 'pastel-night'],
] as const;

test('/dev/ui passes axe in a sample of light and dark themes', async ({ page }, info) => {
  const d = messages(info).devUi;
  const errors: string[] = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/dev/ui');
  await expect(page.locator('section[data-theme="dark"]')).toBeVisible();
  const overflows = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth,
  );
  expect(overflows).toBe(false);

  for (const [light, dark] of SAMPLE) {
    await page.getByRole('combobox', { name: d.lightTheme }).selectOption(light);
    await page.getByRole('combobox', { name: d.darkTheme }).selectOption(dark);
    await expect(page.locator('section[data-theme="light"]')).toHaveAttribute(
      'data-palette',
      light,
    );
    await expect(page.locator('section[data-theme="dark"]')).toHaveAttribute('data-palette', dark);
    const results = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
      .analyze();
    const summary = results.violations.map(
      (v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`,
    );
    expect(summary, `${light} / ${dark}`).toEqual([]);
  }
  expect(errors).toEqual([]);
});

test('the sheet opens with a grab handle that closes it', async ({ page }, info) => {
  const th = info.project.name.endsWith('-th');
  await page.goto('/dev/ui');
  await page
    .locator('section[data-theme="light"]')
    .getByRole('button', { name: th ? 'เปิดแผ่นล่าง' : 'Open sheet' })
    .click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  const results = await new AxeBuilder({ page }).include('dialog[open]').analyze();
  expect(results.violations.map((v) => v.id)).toEqual([]);
  await dialog
    .getByRole('button', { name: th ? 'ปิด' : 'Close' })
    .last()
    .click();
  await expect(dialog).toBeHidden();
});
