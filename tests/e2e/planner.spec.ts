// Planner: a Calendar day's Plan button opens its timeline; work is planned by a tap (the next
// free time) or by dragging it onto a time, moved and stretched by its edges, and edited in a sheet.
import { expect, test, type Locator, type Page, type TestInfo } from '@playwright/test';
import { messages } from './helpers';

const NOW = new Date('2026-09-23T10:00:00+07:00'); // a Wednesday; school ends at 16:00
const phone = (info: TestInfo) => info.project.name.startsWith('mobile');

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(NOW);
});

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** "4:00 PM" in English, "16:00" in Thai (each language's default clock). */
const clock = (info: TestInfo, h: number, m: number) => {
  const mm = String(m).padStart(2, '0');
  return info.project.name.endsWith('-th')
    ? `${String(h).padStart(2, '0')}:${mm}`
    : `${h % 12 || 12}:${mm} ${h < 12 ? 'AM' : 'PM'}`;
};
/** A planned block's button: "Worksheet 5.2, 4:00 PM to 4:45 PM". */
const block = (
  page: Page,
  info: TestInfo,
  title: string,
  from: [number, number],
  to: [number, number],
) => {
  const m = messages(info);
  const time = m.format.timeRange
    .replace('{start}', clock(info, ...from))
    .replace('{end}', clock(info, ...to));
  return page.getByRole('button', {
    name: m.planner.blockLabel.replace('{title}', title).replace('{time}', time),
    exact: true,
  });
};
/** A tray card: "Plan Worksheet 5.2: Math, Today". */
const card = (scope: Page | Locator, info: TestInfo, title: string) =>
  scope.getByRole('button', {
    name: new RegExp(
      `^${escape(messages(info).planner.addLabel.replace('{title}', title).split('{details}')[0]!)}`,
    ),
  });

/** The page y of a time on the timeline, scrolled into view first. */
async function yOf(timeline: Locator, minute: number) {
  return timeline.evaluate((el, min) => {
    const at = 12 + (min * 64) / 60;
    if (at < el.scrollTop + 40 || at > el.scrollTop + el.clientHeight - 60)
      el.scrollTop = at - el.clientHeight / 2;
    return el.getBoundingClientRect().top + at - el.scrollTop;
  }, minute);
}

/** A drag: the mouse on desktop; a real finger on phones (hold, then move), through CDP. */
async function dragTo(
  page: Page,
  info: TestInfo,
  from: { x: number; y: number },
  to: { x: number; y: number },
  hold = true,
) {
  const steps = 10;
  if (!phone(info)) {
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(to.x, to.y, { steps });
    await page.mouse.up();
    return;
  }
  const cdp = await page.context().newCDPSession(page);
  const touch = (type: string, x = 0, y = 0) =>
    cdp.send('Input.dispatchTouchEvent', {
      type: type as 'touchStart',
      touchPoints: type === 'touchEnd' ? [] : [{ x, y }],
    });
  await touch('touchStart', from.x, from.y);
  if (hold) await page.waitForTimeout(450);
  for (let i = 1; i <= steps; i++)
    await touch(
      'touchMove',
      from.x + ((to.x - from.x) * i) / steps,
      from.y + ((to.y - from.y) * i) / steps,
    );
  await touch('touchEnd');
}

test('planner: a Calendar day opens it; a tap plans work for the next free time, Undo takes it off', async ({
  page,
}, info) => {
  const m = messages(info);
  await page.goto('/dashboard/schedule');
  await page.getByRole('link', { name: new RegExp(`^${escape(m.schedule.plan)}`) }).click();
  await expect(page).toHaveURL(/\/dashboard\/schedule\/plan\?day=2026-09-23$/);
  await expect(page.getByText(m.planner.todayTitle, { exact: true }).first()).toBeVisible();

  // After school (16:00), at its usual length (workload 2: 45 minutes).
  await card(page, info, 'Worksheet 5.2').click();
  await expect(block(page, info, 'Worksheet 5.2', [16, 0], [16, 45])).toBeVisible();
  await expect(card(page, info, 'Worksheet 5.2')).toHaveCount(0);
  const toasts = page.getByRole('region', { name: m.toast.region });
  await expect(
    toasts.getByText(m.planner.planned.replace('{time}', clock(info, 16, 0))),
  ).toBeVisible();
  await toasts.getByRole('button', { name: m.common.undo }).click();
  await expect(page.locator('[data-block]')).toHaveCount(0);
  await expect(card(page, info, 'Worksheet 5.2')).toBeVisible();

  // Back: the Calendar is on the same day.
  await page.getByRole('link', { name: m.planner.back }).click();
  await expect(page).toHaveURL(/\/dashboard\/schedule\?day=2026-09-23$/);
});

test('planner: a block opens its sheet, which sets its length and takes it off the plan', async ({
  page,
}, info) => {
  const m = messages(info);
  await page.goto('/dashboard/schedule/plan?day=2026-09-24');
  const unit3 = block(page, info, 'Unit 3 test', [16, 30], [18, 0]);
  await expect(unit3).toBeVisible();
  // A finger's first tap selects (the edges show), the second opens; a mouse opens at once.
  if (phone(info)) {
    await unit3.tap();
    await expect(page.locator('[data-edge="bottom"]').filter({ visible: true })).toHaveCount(1);
    await unit3.tap();
  } else await unit3.click();
  const sheet = page.getByRole('dialog', { name: 'Unit 3 test' });
  await sheet.getByLabel(m.planner.length).selectOption('60');
  await expect(block(page, info, 'Unit 3 test', [16, 30], [17, 30])).toBeAttached();
  await sheet.getByRole('button', { name: m.planner.remove }).click();
  await expect(sheet).toHaveCount(0);
  await expect(page.locator('[data-block]')).toHaveCount(1); // the reading is still on
  await page
    .getByRole('region', { name: m.toast.region })
    .getByRole('button', { name: m.common.undo })
    .click();
  await expect(block(page, info, 'Unit 3 test', [16, 30], [17, 30])).toBeVisible();
});

test('planner: drag work onto a time, then stretch it by its bottom edge', async ({
  page,
}, info) => {
  await page.goto('/dashboard/schedule/plan?day=2026-09-23');
  const timeline = page.locator('[data-timeline]');
  const worksheet = card(page, info, 'Worksheet 5.2');
  await worksheet.scrollIntoViewIfNeeded();
  const c = (await worksheet.boundingBox())!;
  const t = (await timeline.boundingBox())!;
  // The card lands with its top 15 minutes above the finger, snapped: 17:20 → 17:00.
  const y = await yOf(timeline, 17 * 60 + 20);
  await dragTo(page, info, { x: c.x + 24, y: c.y + c.height / 2 }, { x: t.x + t.width / 2, y });
  const placed = block(page, info, 'Worksheet 5.2', [17, 0], [17, 45]);
  await expect(placed).toBeVisible();

  // It stays selected, so its edges show; the bottom one makes it end at 18:00.
  const edge = page.locator('[data-edge="bottom"]').filter({ visible: true });
  await expect(edge).toHaveCount(1);
  const to = await yOf(timeline, 18 * 60);
  const e = (await edge.boundingBox())!;
  await dragTo(
    page,
    info,
    { x: e.x + e.width / 2, y: e.y + e.height / 2 },
    { x: e.x + e.width / 2, y: to },
    false,
  );
  await expect(block(page, info, 'Worksheet 5.2', [17, 0], [18, 0])).toBeVisible();
});

test('planner: a tap on an empty time picks work to plan there', async ({ page }, info) => {
  const m = messages(info);
  await page.goto('/dashboard/schedule/plan?day=2026-09-23');
  const timeline = page.locator('[data-timeline]');
  const t = (await timeline.boundingBox())!;
  const y = await yOf(timeline, 19 * 60 + 10); // the half hour it falls in: 19:00
  const x = t.x + t.width - 40;
  if (phone(info)) await page.touchscreen.tap(x, y);
  else await page.mouse.click(x, y);
  const sheet = page.getByRole('dialog', {
    name: m.planner.pickTitle.replace('{time}', clock(info, 19, 0)),
  });
  await card(sheet, info, 'Worksheet 5.2').click();
  await expect(sheet).toHaveCount(0);
  await expect(block(page, info, 'Worksheet 5.2', [19, 0], [19, 45])).toBeVisible();
});

test("planner: the day's events sit beside the plan and open their item", async ({ page }) => {
  await page.goto('/dashboard/schedule/plan?day=2026-09-24');
  const trip = page.locator('[data-timeline]').getByRole('button', { name: /^Field trip/ });
  await trip.click();
  await expect(page.getByRole('dialog', { name: /Field trip/ })).toBeVisible();
});

test('planner: a quick sideways swipe changes the day', async ({ page }, info) => {
  test.skip(!phone(info), 'touch only');
  await page.goto('/dashboard/schedule/plan?day=2026-09-23');
  const t = (await page.locator('[data-timeline]').boundingBox())!;
  const y = t.y + t.height / 2;
  const [left, right] = [t.x + 70, t.x + t.width - 30];
  const first = await page.locator('[data-timeline]').elementHandle();
  await dragTo(page, info, { x: right, y }, { x: left, y }, false);
  await expect(page).toHaveURL(/day=2026-09-24$/);
  // The new day is on screen before swiping back, as a person sees it: since Next 16.4 the URL
  // reaches the page a frame or two after it changes, and a swipe begun on the old day is lost.
  await expect.poll(() => first!.evaluate((el) => el.isConnected)).toBe(false);
  await dragTo(page, info, { x: left, y }, { x: right, y }, false);
  await expect(page).toHaveURL(/day=2026-09-23$/);
});

test("planner: the Hub shows today's next block and opens the plan", async ({ page }, info) => {
  const m = messages(info);
  await page.goto('/dashboard/schedule/plan?day=2026-09-23');
  await card(page, info, 'Worksheet 5.2').click();
  await expect(block(page, info, 'Worksheet 5.2', [16, 0], [16, 45])).toBeVisible();
  await page.goto('/dashboard');
  // Phones and tablets: a button in the band; from 1280px the right column lists the plan.
  const open = phone(info)
    ? page.getByRole('link', {
        name: m.planner.nextLabel
          .replace('{title}', 'Worksheet 5.2')
          .replace('{time}', clock(info, 16, 0)),
      })
    : page.getByRole('link', {
        name: new RegExp(`^Worksheet 5\.2.*${escape(clock(info, 16, 0))}$`),
      });
  await open.click();
  await expect(page).toHaveURL(/\/dashboard\/schedule\/plan\?day=2026-09-23$/);
});
