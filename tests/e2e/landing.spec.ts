// Front page: sections in order, calls to action (sign in first), FAQ, SEO tags, the LCP
// preload, axe in light and dark, and 320px with no sideways scroll, in EN and TH.
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { SIGNED_OUT, messages } from './helpers';

test.describe('signed out', () => {
  test.use(SIGNED_OUT);

  test('sections and calls to action', async ({ page }, info) => {
    const m = messages(info).landing;
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(m.hero.title);
    const order = await page.locator('h2').evaluateAll((hs) => hs.map((h) => h.id).filter(Boolean));
    expect(order).toEqual([
      'how-title',
      'heavy-title',
      'teachers-title',
      'fits-title',
      'faq-title',
      'cta-title',
    ]);
    // Sign in first: the code comes after, only for someone not in a class yet.
    await expect(page.getByRole('link', { name: m.hero.join }).first()).toHaveAttribute(
      'href',
      '/login',
    );
    await expect(page.locator('#privacy')).toHaveCount(0);
    await expect(page.getByRole('link', { name: m.hero.teacher })).toHaveAttribute(
      'href',
      /^\/login/,
    );
    // No placeholder school numbers while brand.ts has none.
    await expect(page.getByText(m.proof.classes, { exact: true })).toHaveCount(0);
  });

  test('screen reader names: header link, CTA, teacher shots', async ({ page }, info) => {
    const m = messages(info).landing;
    await page.goto('/');
    // The header link has one name, not the phone and desktop labels run together.
    const join = page.getByRole('banner').getByRole('link', { name: m.nav.join, exact: true });
    await expect(join).toHaveCount(1);
    await expect(join).toHaveAttribute('href', '/login');
    await expect(page.getByRole('link', { name: `${m.nav.joinShort}${m.nav.join}` })).toHaveCount(
      0,
    );
    // The final CTA is one "Join your class" link to sign-in, with no code field.
    const cta = page.locator('section[aria-labelledby="cta-title"]');
    await expect(cta.getByRole('textbox')).toHaveCount(0);
    await expect(cta.getByRole('link', { name: m.cta.join, exact: true })).toHaveAttribute(
      'href',
      '/login',
    );
    // Each teacher shot says which device it shows (the light copies; each has a dark twin that
    // is display: none in light, so screen readers skip it).
    const light = page.locator(String.raw`img:not(.dark\:block)`);
    const phoneAlt = await page.getByAltText(m.teachers.altPhone).and(light).count();
    const desktopAlt = await page.getByAltText(m.teachers.alt).and(light).count();
    expect([phoneAlt, desktopAlt]).toEqual([1, 1]);
  });

  test('FAQ uses native details; the first answer starts open', async ({ page }, info) => {
    const m = messages(info).landing.faq;
    await page.goto('/');
    const faq = page.locator('#faq details');
    await expect(faq).toHaveCount(4); // q2 (paying) is gone, q4 (class reps) hidden for now
    await expect(faq.first()).toHaveAttribute('open', '');
    await page.getByText(m.q3).click();
    await expect(faq.nth(1)).toHaveAttribute('open', '');
    // One open at a time (<details name>), as in the Motion FAQs Accordion.
    await expect(faq.first()).not.toHaveAttribute('open', '');
    await expect(page.getByText(m.a3.split(' (')[0]!.replace('{appName}', 'mySKhw'))).toBeVisible();
    // Still stuck: the support address.
    await expect(page.locator('#faq a[href="mailto:support.myskhw@gmail.com"]')).toHaveCount(1);
  });

  test('SEO: title, description, Open Graph image, lang, sitemap, LCP preload', async ({
    page,
    request,
  }, info) => {
    const th = info.project.name.endsWith('-th');
    await page.goto('/');
    await expect(page.locator('html')).toHaveAttribute('lang', th ? 'th' : 'en');
    await expect(page).toHaveTitle(/mySKhw/);
    await expect(page.locator('meta[name="description"]')).toHaveAttribute('content', /.{40,}/);
    await expect(page.locator('meta[property="og:image"]')).toHaveAttribute(
      'content',
      new RegExp(`/landing/og-${th ? 'th' : 'en'}\.jpg$`),
    );
    await expect(page.locator('meta[property="og:image:width"]')).toHaveAttribute(
      'content',
      '1200',
    );
    // The LCP image (the hero phone) is preloaded.
    await expect(
      page.locator('link[rel="preload"][as="image"][imagesrcset*="hub-phone"]'),
    ).toHaveCount(1);
    expect((await request.get(`/landing/og-${th ? 'th' : 'en'}.jpg`)).ok()).toBe(true);
    const sitemap = await (await request.get('/sitemap.xml')).text();
    expect(sitemap).toMatch(/<loc>[^<]+\/<\/loc>/);
  });

  for (const scheme of ['light', 'dark'] as const)
    test(`axe clean (${scheme}) and no sideways scroll at 320px`, async ({ page }, info) => {
      await page.emulateMedia({ colorScheme: scheme });
      if (info.project.name.startsWith('mobile'))
        await page.setViewportSize({ width: 320, height: 640 });
      await page.goto('/');
      await page.waitForLoadState('networkidle');
      const results = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
        .analyze();
      expect(
        results.violations.map(
          (v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`,
        ),
      ).toEqual([]);
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth),
      ).toBe(false);
    });
});

test('signed in, the header (desktop) or the menu (phones) opens the dashboard', async ({
  page,
}, info) => {
  const { open, menu, signIn } = messages(info).landing.nav;
  await page.goto('/');
  if (info.project.name.startsWith('mobile')) {
    await page.getByRole('button', { name: menu }).click();
    await expect(page.getByRole('link', { name: signIn, exact: true })).toHaveCount(0);
  }
  // The header learns who's signed in only when the page goes idle (up to 2 s, then the store
  // loads), which a dev server under the whole suite can push past the default 5 s.
  await expect(
    page.getByRole('link', { name: open, exact: true }).filter({ visible: true }),
  ).toHaveAttribute('href', '/dashboard', { timeout: 15_000 });
});

test.describe('phone menu', () => {
  test.use(SIGNED_OUT);
  test('opens and closes on Esc, a link, or a tap outside', async ({ page }, info) => {
    test.skip(!info.project.name.startsWith('mobile'), 'the menu is for phones');
    const { menu, faq } = messages(info).landing.nav;
    await page.goto('/');
    const button = page.getByRole('button', { name: menu });
    await button.click();
    await expect(button).toHaveAttribute('aria-expanded', 'true');
    await page.keyboard.press('Escape');
    await expect(button).toHaveAttribute('aria-expanded', 'false');
    await expect(button).toBeFocused();
    await button.click();
    await page.getByRole('link', { name: faq, exact: true }).click();
    await expect(button).toHaveAttribute('aria-expanded', 'false');
    await button.click();
    await page.mouse.click(8, 200); // the hero headline, not a link
    await expect(button).toHaveAttribute('aria-expanded', 'false');
  });
});

test('an unknown URL gets the branded 404 with a way back', async ({ page }, info) => {
  const m = messages(info).notFound;
  const res = await page.goto('/no-such-page');
  expect(res?.status()).toBe(404);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(m.title);
  await expect(page.getByText(m.body, { exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: m.home })).toHaveAttribute('href', '/');
});
