import { defineConfig } from '@playwright/test';

const mobile = {
  viewport: { width: 375, height: 667 },
  isMobile: true,
  hasTouch: true,
  deviceScaleFactor: 2,
};
const desktop = { viewport: { width: 1440, height: 900 } };

// Projects: mobile-375 + desktop-1440, each in en + th (locale drives Accept-Language → app language).
export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  // The school's time zone, so day boundaries match the seed and the unit tests.
  use: {
    baseURL: 'http://localhost:3200',
    browserName: 'chromium',
    timezoneId: 'Asia/Bangkok',
    // Signed in as Alex (the demo student) unless a test opts out; auth.spec.ts starts signed out.
    storageState: 'tests/e2e/signed-in.json',
    trace: 'on-first-retry',
    // Optional: a pre-installed Chromium when the bundled revision isn't downloaded (e.g. cloud
    // sandboxes). Unset = Playwright's own browser.
    launchOptions: process.env.PW_CHROMIUM_PATH
      ? { executablePath: process.env.PW_CHROMIUM_PATH }
      : {},
  },
  projects: [
    { name: 'mobile-375-en', use: { ...mobile, locale: 'en-US' } },
    { name: 'mobile-375-th', use: { ...mobile, locale: 'th-TH' } },
    { name: 'desktop-1440-en', use: { ...desktop, locale: 'en-US' } },
    { name: 'desktop-1440-th', use: { ...desktop, locale: 'th-TH' } },
  ],
  webServer: [
    {
      // Its own port: a dev server on :3000 may be running the real backend (.env.local).
      command: 'npm run dev -- -p 3200',
      url: 'http://localhost:3200',
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
      // The suite runs on the mock with its demo school, whatever .env.local says.
      env: {
        NEXT_PUBLIC_DEV_TOOLS: 'true',
        NEXT_PUBLIC_BACKEND: 'mock',
        NEXT_PUBLIC_SCHOOL_DOMAIN: '',
        NEXT_DIST_DIR: '.next-e2e',
      },
    },
    {
      // The public demo build (demo.spec.ts): the same mock with NEXT_PUBLIC_DEMO_SITE, no Dev Tool.
      command: 'npm run dev -- -p 3201',
      url: 'http://localhost:3201',
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
      env: {
        NEXT_PUBLIC_DEV_TOOLS: 'false',
        NEXT_PUBLIC_DEMO_SITE: 'true',
        NEXT_PUBLIC_BACKEND: 'mock',
        NEXT_PUBLIC_SCHOOL_DOMAIN: '',
        NEXT_DIST_DIR: '.next-e2e-demo',
      },
    },
  ],
});
