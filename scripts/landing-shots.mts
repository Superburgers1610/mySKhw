// Real app screenshots for the front page: `npm run landing:shots`.
// Starts `next dev` on :3210 with the Dev Tool off, unless LANDING_URL points at a running server.
// Captures each screen in EN and TH with the clock fixed to the demo moment (Wed 23 Sep 2026,
// 10:00 Bangkok) into public/landing/<name>-<locale>.webp. --og adds the 1200×630 hero as og-<locale>.jpg.
// WebP only: AVIF is left off because its encoder hung on some shots in the image optimizer.
import { spawn, execSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { chromium, type Locator, type Page } from '@playwright/test';
import sharp from 'sharp';
import en from '../messages/en.json' with { type: 'json' };
import th from '../messages/th.json' with { type: 'json' };

type Shot = {
  url: string;
  user?: string | null;
  width: 375 | 1024 | 1280 | 1440 | 1200;
  theme?: 'light' | 'dark';
  settings?: Record<string, unknown>;
  then?: (p: Page, m: typeof en) => Promise<unknown>;
  /** Screenshot just this element instead of the viewport. */
  clip?: string | ((p: Page, m: typeof en) => Locator);
  /** With `clip`: CSS px of the page beside the element (so a crop reads as part of the app). */
  pad?: number;
  /** Also shoot it in the dark theme, as <name>-dark-<locale>.webp (the page swaps by theme). */
  dark?: boolean;
  /** CSS px to cut off the bottom (the sheet's top edge under the phone band). */
  trim?: number;
  /** CSS px to cut off the top (a sheet's rounded corners would show the navy behind them). */
  cutTop?: number;
  /** Shoot right after `then` (a moment that would pass while settling). */
  noSettle?: boolean;
};

const click = (name: string) => (p: Page) =>
  p.getByRole('button', { name }).filter({ visible: true }).first().click();

/**
 * The front page's demo content, in English in both languages: the names, classes, subjects and
 * titles the landing shots show, laid over the app's demo (src/store/seed.ts). Only what the shots
 * show is mapped; the rest of the demo is renamed where it could otherwise slip into a shot.
 */
const ME = { name: 'Alisa Kujou', email: 'alisa.kuj@student.sk.ac.th' };
const TEACHER = 'Nathan Runner';
const CLASSES = { 'c-g10b': 'M305', 'c-robotics': 'M306', 'c-g11a': 'M607' };
/** Students in each class (counted ones: students and class reps). */
const CLASS_SIZES: Record<string, number> = { 'c-g10b': 30, 'c-robotics': 30, 'c-g11a': 41 };
/** The seed's subjects, in order, renamed (a subject's items move with it unless re-pointed). */
const SUBJECTS: Record<string, [name: string, color: string]> = {
  's-math': ['Thai', 'blue'],
  's-physics': ['Reading & Writing', 'teal'],
  's-chem': ['Core Mathematics', 'green'],
  's-bio': ['Social Studies', 'ochre'],
  's-english': ['Additional Mathematics', 'rust'],
  's-history': ['History', 'wine'],
  's-geo': ['P.E.', 'neutral'],
  's-art': ['Core English', 'violet'],
  's-pe': ['Health', 'olive'],
};
/**
 * The roster's "Not yet" list (the teacher shot) is A to Z. The first six names go to the demo
 * student's classmates (after Peter, u-alex); everyone else not done is renamed after "Tony Stark".
 */
const NAMES: Record<string, string> = {
  'u-alvarez': TEACHER,
  'u-arthit': 'Freddy Fazbear',
  'u-ava': 'Hey Verity',
  'u-bua': 'Kittipol Ying',
  'u-chai': 'Paul Walker',
  'u-jordan': 'Toby Smith',
  'u-kan': 'Tony Stark',
  'u-krit': 'Udom Saengthong',
  'u-lily': 'Valerie Lim',
  'u-dee': 'Vichai Sornsri',
  'u-max': 'Wanida Sukjai',
  'u-mia': 'Warut Chanpen',
  'u-mint': 'Wichuda Phrom',
  'u-niran': 'Yada Srisai',
  'u-nok': 'Yui Tanaka',
  'u-pim': 'Zin Thant',
};
/** [title, subject id (null: class-wide), type] by item id; dates and the rest stay the seed's. */
const ITEMS: Record<string, [string, string | null, string?]> = {
  'a-essay-outline': ['Finish essay', 's-pe'],
  'a-problem-set-4': ['Research Paper SDG', 's-bio', 'PROJECT'],
  'a-vocab-quiz': ['Prepare World War 2 Presentation', 's-history', 'PROJECT'],
  'a-lab-report': ['IELTS Essay Practice', 's-physics'],
  'a-worksheet-5-2': ['Finish worksheet', 's-geo'],
  'a-read-ch4': ['Prepare for presentation', 's-art'],
  'a-unit3-test': ['Poem Unit Test', 's-math'],
  'a-ch5-test': ['Unit Test Parabola', 's-english'],
  // Not in the shots, renamed so nothing odd can scroll into one.
  'a-kinematics-quiz': ['Vocabulary quiz', 's-physics'],
  'a-essay-draft': ['Essay draft: My hometown', 's-physics'],
  'a-map-labelling': ['Map labelling', 's-bio'],
  'a-still-life': ['Short story project', 's-art'],
  'a-balancing': ['Algebra practice', 's-chem'],
  'a-periodic-quiz': ['Fractions quiz', 's-chem'],
  'a-catapult': ['Community survey', 's-bio'],
  'a-fitness-log': ['Healthy eating log', 's-pe'],
  'a-book-review': ['Book review', 's-art'],
  'a-sketchbook': ['Fitness log', 's-geo'],
  'a-no-lab': ['Scout Camp is on 4–6 November', null],
};
const TASKS: Record<string, string> = {
  'p-graph-paper': 'Buy A3 paper',
  'p-study-unit3': 'Send Permission Slip for Scout Camp',
  'p-print-handout': 'Print worksheet',
};

type Entity = Record<string, unknown> & { id: string };
type Table = Record<string, Entity>;
/** The app's persisted demo (one load, with the clock fixed), changed into the front page's. */
function landingDemo(state: Record<string, unknown>) {
  const s = state as Record<string, Table> & Record<string, unknown>;
  const users = s.users!;
  for (const [id, name] of Object.entries(NAMES)) users[id]!.fullName = name;
  Object.assign(users['u-alex']!, { fullName: ME.name, email: ME.email });
  for (const [id, name] of Object.entries(CLASSES)) s.classes![id]!.name = name;
  for (const [id, [name, color]] of Object.entries(SUBJECTS)) {
    const subject = s.subjects![id]!;
    Object.assign(subject, { name, color });
    delete subject.teacherName;
  }
  for (const [id, [title, subjectId, type]] of Object.entries(ITEMS))
    Object.assign(s.assignments![id]!, { title, subjectId, ...(type ? { type } : {}) });
  // Singapore Camp, Monday 28 September to Friday 2 October, all day.
  Object.assign(s.assignments!['a-field-trip']!, {
    title: 'Singapore Camp',
    location: 'Singapore',
    allDay: true,
    dueDate: '2026-09-27T17:00:00.000Z',
    endDate: '2026-10-01T17:00:00.000Z',
  });
  for (const [id, title] of Object.entries(TASKS)) s.personalTasks![id]!.title = title;
  // Class sizes: extra students (done when the one they copy is, so the roster's order holds).
  const members = s.memberships!;
  const completions = s.completions!;
  let n = 0;
  for (const [classId, size] of Object.entries(CLASS_SIZES)) {
    const counted = Object.values(members).filter(
      (m) => m.classId === classId && m.role !== 'TEACHER',
    );
    const like = ['u-sam', 'u-ice'];
    for (let i = counted.length; i < size; i++) {
      const id = `u-extra-${++n}`;
      users[id] = {
        id,
        email: `student${n}@student.sk.ac.th`,
        fullName: `Zz Student ${n}`,
        username: `student${n}`,
        avatarColor: 'blue',
        createdAt: users['u-alex']!.createdAt,
      };
      members[`m-${classId}-${id}`] = {
        id: `m-${classId}-${id}`,
        classId,
        userId: id,
        role: 'STUDENT',
        joinedAt: users['u-alex']!.createdAt,
      };
      const twin = classId === 'c-g10b' ? like[i % like.length] : null;
      for (const c of Object.values(completions).filter((c) => c.userId === twin))
        completions[`k-${c.assignmentId}-${id}`] = {
          ...c,
          id: `k-${c.assignmentId}-${id}`,
          userId: id,
        };
    }
  }
  return s;
}

const CAL = {
  googleCalendar: {
    status: 'active',
    email: ME.email,
    lastSyncedAt: '2026-09-23T02:59:00.000Z',
    options: {
      includePersonal: true,
      includeEvents: true,
      includeAnnouncements: false,
      keepCompleted: false,
      useGoogleReminders: false,
    },
  },
};

/** How it works: a class rep posts an item, then it's checked off. */
const STEP_TITLE = { en: 'WS 1.4', th: 'WS 1.4' };
const STEP_SUBJECT = 'Core Mathematics';
/** The day group holding the posted item: How it works shows just that part of the list. */
const stepGroup = (p: Page, m: typeof en) =>
  p
    .getByRole('checkbox', { name: m === th ? STEP_TITLE.th : STEP_TITLE.en })
    .locator('xpath=ancestor::section[1]');
async function postItem(p: Page, m: typeof en) {
  const title = m === th ? STEP_TITLE.th : STEP_TITLE.en;
  await click(m.hub.fab)(p);
  await p.getByRole('dialog').getByRole('textbox', { name: m.task.title }).fill(title);
  await p
    .getByRole('radiogroup', { name: m.form.subject })
    .getByRole('radio', { name: STEP_SUBJECT })
    .click();
  await p.getByRole('dialog').getByRole('button', { name: m.form.post }).click();
  await p.getByRole('dialog').waitFor({ state: 'hidden' });
  return title;
}

const SHOTS: Record<string, Shot> = {
  'hub-phone': { url: '/dashboard', width: 375 },
  'hub-phone-dark': { url: '/dashboard', width: 375, theme: 'dark' },
  // 1024 wide: the hero shows it about 640px wide, so its text stays legible.
  'hub-desktop': { url: '/dashboard', width: 1024, dark: true },
  band: { url: '/dashboard', width: 1440, clip: 'header.bg-band' },
  'band-phone': { url: '/dashboard', width: 375, clip: 'header.bg-band', trim: 22 },
  form: {
    url: '/dashboard',
    user: 'u-mia',
    width: 375,
    then: (p, m) => click(m.hub.fab)(p),
    clip: (p) => p.getByRole('dialog'),
    cutTop: 24, // --radius-sheet; the landing's frame rounds the corners instead
    dark: true,
  },
  'step-hub': {
    url: '/dashboard',
    user: 'u-mia',
    width: 375,
    then: postItem,
    clip: stepGroup,
    pad: 12,
    dark: true,
  },
  'step-done': {
    url: '/dashboard',
    user: 'u-mia',
    width: 375,
    then: async (p, m) => {
      const title = await postItem(p, m);
      await p.waitForTimeout(5500); // the "posted" toast leaves
      await p.getByRole('checkbox', { name: title }).click();
      // Shot while the ticked row still lingers (600 ms), with the undo toast.
      await p.waitForTimeout(200);
    },
    noSettle: true,
    clip: stepGroup,
    pad: 12,
    dark: true,
  },
  'teacher-phone': { url: '/dashboard', user: 'u-alvarez', width: 375, dark: true },
  // 1280 (the roster docks from there): the page shows it about 1150px wide, near 1:1.
  'teacher-desktop': {
    url: '/dashboard?roster=a-lab-report',
    user: 'u-alvarez',
    width: 1280,
    dark: true,
  },
  calendar: { url: '/settings/calendar', width: 375, settings: CAL, dark: true },
};
const OG: Shot = { url: '/', user: null, width: 1200 };

const PORT = 3210;
const base = process.env.LANDING_URL ?? `http://localhost:${PORT}`;
const og = process.argv.includes('--og');
const only = process.argv.slice(2).filter((a) => !a.startsWith('--'));

async function up() {
  try {
    return (await fetch(`${base}/login`)).ok;
  } catch {
    return false;
  }
}

let server: ReturnType<typeof spawn> | undefined;
if (!(await up())) {
  server = spawn(`npx next dev -p ${PORT}`, {
    shell: true,
    stdio: 'ignore',
    detached: process.platform !== 'win32',
    env: { ...process.env, NEXT_PUBLIC_DEV_TOOLS: 'false', NEXT_PUBLIC_BACKEND: 'mock' },
  });
  for (let i = 0; i < 120 && !(await up()); i++) await new Promise((r) => setTimeout(r, 1000));
}

mkdirSync('public/landing', { recursive: true });
const browser = await chromium.launch(
  process.env.PW_CHROMIUM_PATH ? { executablePath: process.env.PW_CHROMIUM_PATH } : {},
);

const NOW = new Date('2026-09-23T10:00:00+07:00');

/**
 * The app's demo as it persists it: an old storage version makes the app seed fresh and write the
 * whole state back (it keeps only settings across versions), which the shots then start from.
 */
async function loadDemo() {
  const ctx = await browser.newContext({ timezoneId: 'Asia/Bangkok' });
  const page = await ctx.newPage();
  await page.clock.setFixedTime(NOW);
  await page.addInitScript(() =>
    localStorage.setItem('myskhw:v1', JSON.stringify({ state: { settings: {} }, version: 5 })),
  );
  await page.goto(`${base}/login`);
  await page.waitForFunction(() => localStorage.getItem('myskhw:v1')?.includes('"assignments"'));
  const saved = JSON.parse((await page.evaluate(() => localStorage.getItem('myskhw:v1')))!);
  await ctx.close();
  return landingDemo(saved.state);
}
const demo = await loadDemo();

async function capture(shot: Shot, locale: 'en' | 'th') {
  const phone = shot.width === 375;
  const ctx = await browser.newContext({
    viewport: {
      width: shot.width,
      height: phone
        ? 812
        : (({ 1200: 630, 1024: 640, 1280: 800 } as Record<number, number>)[shot.width] ?? 900),
    },
    deviceScaleFactor: shot.width === 1200 ? 1 : 2,
    locale: locale === 'th' ? 'th-TH' : 'en-US',
    timezoneId: 'Asia/Bangkok',
    isMobile: phone,
    hasTouch: phone,
    reducedMotion: 'reduce',
  });
  const page = await ctx.newPage();
  await page.clock.setFixedTime(NOW);
  const user = shot.user === undefined ? 'u-alex' : shot.user;
  const state = {
    ...demo,
    settings: {
      ...(demo.settings as object),
      theme: shot.theme ?? 'light',
      locale,
      ...shot.settings,
    },
    ...(user ? { session: { userId: user, provider: 'google' } } : {}),
  };
  await page.addInitScript(
    (s) => localStorage.setItem('myskhw:v1', JSON.stringify({ state: s, version: 7 })),
    state,
  );
  await page.goto(`${base}${shot.url}`);
  await page.locator('main:visible, h1:visible').first().waitFor();
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(700);
  await shot.then?.(page, locale === 'th' ? th : en);
  // No focus rings in the shots, and no Next dev overlay: its issues badge shows even with
  // devIndicators off.
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.addStyleTag({ content: 'nextjs-portal { display: none !important; }' });
  if (!shot.noSettle) await page.waitForTimeout(700);
  const el = shot.clip
    ? (typeof shot.clip === 'string'
        ? page.locator(shot.clip)
        : shot.clip(page, locale === 'th' ? th : en)
      ).first()
    : null;
  const box = el && shot.pad ? await el.boundingBox() : null;
  const png = box
    ? await page.screenshot({
        clip: {
          x: box.x - shot.pad!,
          // Only 4px above and below: the neighbouring groups start right there.
          y: box.y - 4,
          width: box.width + shot.pad! * 2,
          height: box.height + 8,
        },
      })
    : el
      ? await el.screenshot()
      : await page.screenshot();
  await ctx.close();
  return png;
}

try {
  for (const locale of ['en', 'th'] as const) {
    for (const [name, shot] of Object.entries(SHOTS)) {
      if (only.length && !only.includes(name)) continue;
      for (const theme of shot.dark ? (['light', 'dark'] as const) : [shot.theme]) {
        let img = sharp(await capture({ ...shot, theme }, locale));
        if (shot.trim || shot.cutTop) {
          const { width, height } = await img.metadata();
          const top = (shot.cutTop ?? 0) * 2;
          img = sharp(
            await img
              .extract({ left: 0, top, width, height: height - top - (shot.trim ?? 0) * 2 })
              .toBuffer(),
          );
        }
        const file = `${name}${shot.dark && theme === 'dark' ? '-dark' : ''}-${locale}`;
        await img.webp({ quality: 92 }).toFile(`public/landing/${file}.webp`);
        console.log(file);
      }
    }
    if (og) {
      const png = await capture(OG, locale);
      await sharp(png)
        .jpeg({ quality: 86, mozjpeg: true })
        .toFile(`public/landing/og-${locale}.jpg`);
      console.log(`og-${locale}`);
    }
  }
} finally {
  await browser.close();
  if (server?.pid && process.platform === 'win32')
    execSync(`taskkill /pid ${server.pid} /T /F`, { stdio: 'ignore' });
  else if (server?.pid) process.kill(-server.pid);
}
