// The waves still: one frame of the front page's live waves, alpha only, for touch devices and
// reduced motion (HeroMotion.tsx draws it into a canvas). Re-run after changing the shader or the
// band tokens.
//   node scripts/waves-still.mts [--url=http://localhost:3000]   (a dev or production server)
import { chromium } from '@playwright/test';
import sharp from 'sharp';

const url = process.argv.find((a) => a.startsWith('--url='))?.slice(6) ?? 'http://localhost:3000';
const out = 'public/landing/waves.webp';

const browser = await chromium.launch({
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
// HeroMotion shows the still on software WebGL; here SwiftShader renders the live waves on
// purpose, so report a GPU name (0x9246: UNMASKED_RENDERER_WEBGL).
await page.addInitScript(() => {
  const get = WebGL2RenderingContext.prototype.getParameter;
  WebGL2RenderingContext.prototype.getParameter = function (p: number) {
    return p === 0x9246 ? 'still generator' : get.call(this, p);
  };
});
await page.goto(url);
await page.locator('.hero-waves[data-live] canvas').waitFor({ timeout: 20_000 });
await page.waitForTimeout(3000); // a few seconds in, the swell is fuller
await page.addStyleTag({
  content: `html, body, [data-motion='hero'] { background: transparent !important; }
    [data-motion='hero'] > :not(.hero-waves), header, main, footer { visibility: hidden !important; }
    .hero-waves canvas { opacity: 1 !important; transition: none !important; }`,
});
await page.waitForTimeout(100);
const png = await page
  .locator('.hero-waves')
  .screenshot({ omitBackground: true, animations: 'disabled' });
await browser.close();

const info = await sharp(png)
  .resize({ width: 960 })
  .webp({ quality: 70, alphaQuality: 70 })
  .toFile(out);
console.log(`${out}: ${info.width}×${info.height}, ${Math.round(info.size / 1024)} KB`);
