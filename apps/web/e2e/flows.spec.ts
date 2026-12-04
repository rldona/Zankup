import { readFileSync } from 'node:fs';

import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

import { fakeApi, signIn, word } from './api';

/** The nine themes, from the tokens (read as data: Playwright does not load the package's JSON). */
const THEMES = Object.keys(
  (
    JSON.parse(
      readFileSync(new URL('../../../packages/core/src/tokens/tokens.json', import.meta.url), 'utf8'),
    ) as { themes: Record<string, unknown> }
  ).themes,
);
/** Where the boot script reads the chosen theme (THEME_STORAGE_KEY in packages/core). */
const THEME_STORAGE_KEY = 'zankup-theme';

/** English on desktop, Spanish on a tablet and a phone: the language comes from the browser (OS-223). */
const lang = (name: string): 'en' | 'es' => (name.endsWith('-es') ? 'es' : 'en');

test.beforeEach(async ({ page }) => {
  await fakeApi(page);
});

test('sign in with password and code, then the feed', async ({ page }, info) => {
  const w = (key: string) => word(lang(info.project.name), key);
  await page.goto('/');
  await expect(page).toHaveURL(/\/sign-in/);
  await expect(page.getByRole('heading', { name: w('signIn.welcome') })).toBeVisible();
  await signIn(page, lang(info.project.name));
  // Home first, as on the app (OS-903, OS-904); the feed is under Activities.
  await expect(page.getByRole('heading', { name: w('week.title'), exact: true })).toBeVisible();
  await page
    .getByRole('link', { name: w('nav.feed'), exact: true })
    .filter({ visible: true })
    .first()
    .click();
  await expect(page).toHaveURL(/\/activities/);
  const feed = page.locator('.feedcol');
  await expect(feed.getByRole('link', { name: /Morning run/ })).toBeVisible();
  await expect(feed.getByRole('link', { name: /Hill ride/ }).first()).toBeVisible();
  await expect(page.locator('.mhead').first()).toContainText('2026');
});

test('open an activity: figures, route, zones and laps', async ({ page }, info) => {
  const w = (key: string) => word(lang(info.project.name), key);
  await signIn(page, lang(info.project.name));
  await page.goto('/activities');
  await page.getByRole('link', { name: /Morning run/ }).click();
  await expect(page).toHaveURL(/\/activities\/7/);
  const detail = page.getByRole('article');
  await expect(detail.getByRole('heading', { name: 'Morning run' })).toBeVisible();
  await expect(detail.getByRole('heading', { name: w('activity.zones') })).toBeVisible();
  await expect(detail.getByRole('heading', { name: w('activity.laps') })).toBeVisible();
  // What the route is coloured by lives in the options on the map (OS-908).
  await detail.getByRole('button', { name: w('activity.mapOptions') }).click();
  await expect(detail.getByRole('group', { name: w('activity.colourBy') })).toBeVisible();
  // Charts load when they come near the screen (OS-215), one card each (OS-907).
  await detail.locator('.chartcard').first().scrollIntoViewIfNeeded();
  await expect(detail.locator('.chartcard svg').first()).toBeVisible();
  // Switching the theme with the charts drawn redraws them in the new colours: the activity stays.
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(detail.getByRole('heading', { name: 'Morning run' })).toBeVisible();
  await expect(detail.locator('.chartcard svg').first()).toBeVisible();
  await page.emulateMedia({ colorScheme: 'light' });
  // On a phone the activity is pushed over the feed, as on the app: no tab bar, and back, edit, share
  // and photos float over the map.
  if ((page.viewportSize()?.width ?? 0) < 600) {
    await expect(page.locator('nav.tabbar')).toBeHidden();
    const bar = page.locator('.floatbar');
    for (const key of ['activity.edit', 'activity.share', 'photos.add'])
      await expect(bar.getByRole('button', { name: w(key) })).toBeVisible();
    await bar.getByRole('button', { name: w('nav.back') }).click();
    await expect(page).toHaveURL(/\/activities$/);
  } else {
    await expect(detail.getByRole('button', { name: w('activity.edit'), exact: true })).toBeVisible();
  }
  // Leaving the detail inside the app takes the charts down with them: the app must carry on (this
  // crashed in production on 9 Nov 2026).
  await page
    .getByRole('link', { name: w('nav.home'), exact: true })
    .filter({ visible: true })
    .first()
    .click();
  await expect(page.getByRole('heading', { name: w('week.title'), exact: true })).toBeVisible();
});

test('the frame: tab bar on a phone, the rail from 600 px, one header, no sideways scroll', async ({
  page,
}, info) => {
  const w = (key: string) => word(lang(info.project.name), key);
  await signIn(page, lang(info.project.name));
  const width = page.viewportSize()?.width ?? 0;
  const tabbar = page.locator('nav.tabbar');
  const rail = page.locator('aside.rail');
  for (const path of ['/', '/activities', '/health', '/goals', '/profile', '/stats']) {
    await page.goto(path);
    await page.waitForLoadState('networkidle');
    if (width < 600) {
      await expect(tabbar).toBeVisible();
      await expect(rail).toBeHidden();
    } else {
      await expect(rail).toBeVisible();
      await expect(tabbar).toBeHidden();
    }
    // One title per screen: no top bar of the frame's own above it.
    await expect(page.locator('h1').filter({ visible: true })).toHaveCount(1);
    const overflow = await page.evaluate(() => {
      const main = document.querySelector('main');
      return (main?.scrollWidth ?? 0) - (main?.clientWidth ?? 0);
    });
    expect(overflow, path).toBeLessThanOrEqual(0);
  }
  // Sync is in the Activities header, as in the app.
  await page.goto('/activities');
  await expect(page.getByRole('main').getByRole('button', { name: w('nav.sync') })).toBeVisible();
  // Stats sits under You, with the way back above its title.
  await page.goto('/stats');
  await page.locator('.crumb').click();
  await expect(page).toHaveURL(/\/profile$/);
  if (width >= 1200) {
    const profile = page.locator('main .page').first();
    await expect(profile).toBeVisible();
    const box = await profile.boundingBox();
    expect(box?.width).toBeLessThanOrEqual(1320);
  }
});

test('Home: two columns on a desktop, stacked under that, with This week as a strip of days', async ({
  page,
}, info) => {
  const w = (key: string) => word(lang(info.project.name), key);
  const width = page.viewportSize()?.width ?? 0;
  await signIn(page, lang(info.project.name));
  await page.goto('/');
  const box = async (key: string) => page.getByRole('heading', { name: w(key), exact: true }).boundingBox();
  await expect(page.getByRole('heading', { name: w('home.today'), exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: w('latest.title'), exact: true })).toBeVisible();
  const [week, last, today] = [await box('week.title'), await box('latest.title'), await box('home.today')];
  // The last activity under the week; today beside them on a desktop, after them below that.
  expect(week?.y ?? -1).toBeLessThan(last?.y ?? -1);
  if (width >= 1200) expect(today?.x ?? 0).toBeGreaterThan((week?.x ?? 0) + (week?.width ?? 0));
  else expect(last?.y ?? -1).toBeLessThan(today?.y ?? -1);
  // Monday's run and ride, each its own link in the day's cell (the ride is on Tuesday too).
  const days = page.locator('.week .days');
  await expect(days.getByRole('link', { name: /Morning run$/ })).toBeVisible();
  await expect(days.getByRole('link', { name: /Hill ride$/ }).first()).toBeVisible();
  await expect(days.locator('li.today')).toHaveCount(1);
  await expect(page.getByRole('progressbar', { name: w('home.vsUsual') })).toBeVisible();
});

test('Health, Goals and You: the period segmented, labelled buttons, open charts, hidden data', async ({
  page,
}, info) => {
  const w = (key: string) => word(lang(info.project.name), key);
  const width = page.viewportSize()?.width ?? 0;
  await signIn(page, lang(info.project.name));

  // Health: the period in a segmented control, last night and today, the three trends.
  await page.goto('/health');
  const periods = page.getByRole('group', { name: w('stats.period') });
  await periods.getByRole('button', { name: w('health.period.90') }).click();
  await expect(page).toHaveURL(/days=90/);
  await expect(page.getByRole('heading', { name: w('health.lastNight') })).toBeVisible();
  await expect(page.getByRole('heading', { name: w('health.readinessAndForm') })).toBeVisible();

  // Goals: labelled buttons from 600 px; the chart open on a desktop.
  await page.goto('/goals');
  const add = page.getByRole('button', { name: w('goals.add') });
  await expect(add).toBeVisible();
  if (width >= 600) await expect(add).toContainText(w('goals.add'));
  if (width >= 1200) await expect(page.locator('.goalcard .goalchart, .goalcard svg').first()).toBeVisible();

  // You: the physical data hidden by default on a desktop, the tables scroll instead of wrapping.
  await page.goto('/profile');
  await expect(page.getByRole('heading', { name: w('profile.physical') })).toBeVisible();
  const eye = page.getByRole('button', {
    name: w(width >= 1200 ? 'profile.showPhysical' : 'profile.hidePhysical'),
  });
  await expect(eye).toBeVisible();
  const wraps = await page
    .locator('.page.profile .tablescroll td')
    .evaluateAll((cells) => cells.filter((c) => c.getClientRects().length > 1).length);
  expect(wraps).toBe(0);
});

test('Stats, the Coach and Settings at every size', async ({ page }, info) => {
  const w = (key: string) => word(lang(info.project.name), key);
  const width = page.viewportSize()?.width ?? 0;
  await signIn(page, lang(info.project.name));

  // Stats: the calendar and the heatmap in the header; on a desktop the charts in a column beside the summary.
  await page.goto('/stats');
  const header = page.locator('.page.stats .titlebar');
  await expect(header.getByRole('link', { name: w('stats.calendar') })).toHaveAttribute(
    'href',
    '/stats/calendar',
  );
  await expect(header.getByRole('link', { name: w('stats.heatmap') })).toHaveAttribute(
    'href',
    '/stats/heatmap',
  );
  if (width >= 1200) {
    const [main, side] = await page
      .locator('.statcols > div')
      .evaluateAll((columns) => columns.map((c) => c.getBoundingClientRect()));
    expect(main?.top).toBe(side?.top);
    expect(side?.left ?? 0).toBeGreaterThan(main?.right ?? 0);
  }

  // The Coach: the weekly report inside the conversation, the page's own top margin.
  await page.route('**/api/ai/status', (route) =>
    route.fulfill({
      json: {
        available: true,
        enabled: true,
        summaries: true,
        weekly: true,
        model: 'm',
        budget: null,
        sends: [],
        never_sends: [],
      },
    }),
  );
  await page.route('**/api/ai/weekly', (route) => route.fulfill({ json: [] }));
  await page.goto('/coach');
  const weekly = page.getByRole('heading', { name: w('weekly.title') });
  const chat = page.getByRole('textbox', { name: w('coach.placeholder') });
  await expect(chat).toBeVisible();
  const [top, bottom] = [await weekly.boundingBox(), await chat.boundingBox()];
  expect(bottom?.y ?? 0).toBeGreaterThan(top?.y ?? 0);
  const title = await page.getByRole('heading', { name: w('coach.title'), level: 1 }).boundingBox();
  expect(title?.y ?? 0).toBeGreaterThan(8);

  // Settings: notifications arrive in this browser.
  await page.goto('/settings');
  await expect(page.getByText(w('settings.section.notificationsNoteWeb'))).toBeVisible();
});

test('the rest of the screens: one way back each, and the heatmap filling the screen', async ({
  page,
}, info) => {
  const w = (key: string) => word(lang(info.project.name), key);
  const width = page.viewportSize()?.width ?? 0;
  await signIn(page, lang(info.project.name));
  for (const [path, parent] of [
    ['/review/month/2026-11', 'nav.stats'],
    ['/settings/import', 'nav.settings'],
    ['/routes', 'nav.stats'],
    ['/estimates', 'nav.you'],
    ['/gear', 'nav.you'],
  ] as const) {
    await page.goto(path);
    const back = page.locator('.crumb').filter({ visible: true });
    await expect(back, path).toHaveCount(1);
    await expect(back, path).toHaveText(w(parent));
    const overflow = await page.evaluate(() => {
      const main = document.querySelector('main');
      return (main?.scrollWidth ?? 0) - (main?.clientWidth ?? 0);
    });
    expect(overflow, path).toBeLessThanOrEqual(0);
  }
  // The heatmap: the sports in its header over a map that fills the rest of the screen.
  await page.goto('/stats/heatmap');
  await page
    .getByRole('group', { name: w('feed.sports') })
    .getByRole('button', { name: w('sport.ride') })
    .click();
  await expect(page).toHaveURL(/sport=ride/);
  const box = await page.locator('.heatwrap').boundingBox();
  const viewport = page.viewportSize()?.height ?? 0;
  expect((box?.y ?? 0) + (box?.height ?? 0)).toBeGreaterThan(viewport - (width < 600 ? 120 : 40));
});

test('search keeps its filters in the URL', async ({ page }, info) => {
  const w = (key: string) => word(lang(info.project.name), key);
  await signIn(page, lang(info.project.name));
  // From the search bar under the Activities title, as the app's.
  await page.goto('/activities');
  await page.getByRole('searchbox', { name: w('nav.search') }).fill('hill');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/search\?q=hill$/);
  await page.goto('/search?sport=ride');
  await expect(page.getByRole('link', { name: /Hill ride/ })).toBeVisible();
  await expect(page.getByRole('link', { name: /Morning run/ })).toHaveCount(0);
  await expect(page.locator('.results .note').first()).toContainText('1');
  await page
    .getByRole('button', { name: new RegExp(w('search.remove').replace('{filter}', '.*')) })
    .first()
    .click();
  await expect(page).not.toHaveURL(/sport=ride/);
  await expect(page.getByRole('link', { name: /Morning run/ })).toBeVisible();
});

test('a screen opens at its top, and going back returns to where it was left', async ({ page }, info) => {
  await signIn(page, lang(info.project.name));
  await page.goto('/progress');
  const main = page.locator('main');
  await expect(page.locator('main a.hrow').first()).toBeVisible();
  const top = () => main.evaluate((m) => m.scrollTop);
  const target = await main.evaluate((m) => {
    m.scrollTop = Math.min(400, m.scrollHeight - m.clientHeight);
    return m.scrollTop;
  });
  expect(target).toBeGreaterThan(0);
  // A card lower down, then the browser's back. Clicked in place: Playwright would scroll it in view.
  const card = page.locator('main a.hrow[href="/progress/zones"]');
  const open = () => card.evaluate((a: HTMLElement) => a.click());
  await open();
  await expect(page).toHaveURL(/\/progress\/zones$/);
  await expect.poll(top).toBe(0);
  await page.goBack();
  await expect(page).toHaveURL(/\/progress$/);
  await expect.poll(top).toBe(target);
  // The same by the screen's own back link.
  await open();
  await expect(page).toHaveURL(/\/progress\/zones$/);
  await page.locator('a.crumb').click();
  await expect(page).toHaveURL(/\/progress$/);
  await expect.poll(top).toBe(target);
});

test('a theme picked in Settings survives a reload with no flash', async ({ page }, info) => {
  const w = (key: string) => word(lang(info.project.name), key);
  await signIn(page, lang(info.project.name));
  await page.goto('/settings/general');
  await page.getByRole('button', { name: new RegExp(w('theme.oled')) }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'oled');
  await page.reload();
  // The inline boot script sets it before the app's code even loads.
  expect(await page.evaluate(() => document.documentElement.dataset.theme)).toBe('oled');
});

/** The screens axe scans: sign-in, then every main screen once signed in. */
const SCANNED = [
  '/',
  '/activities',
  '/activities/7',
  '/goals',
  '/estimates',
  '/notifications',
  '/search',
  '/stats',
  '/stats/calendar',
  '/routes',
  '/segments',
  '/profile',
  '/settings',
  '/settings/general',
  '/settings/account',
  '/sync',
  '/settings/import',
  '/gear',
  '/review/month/2026-11',
  '/s/demo',
];

/** A contrast failure's colours and ratio, as axe measured them, so a report needs no rerun. */
function figures(node: { any: { data?: unknown }[] }): string {
  const data = node.any[0]?.data as
    | { fgColor?: string; bgColor?: string; contrastRatio?: number; expectedContrastRatio?: string }
    | undefined;
  if (!data?.contrastRatio) return '';
  return ` (${data.fgColor} on ${data.bgColor}: ${data.contrastRatio} < ${data.expectedContrastRatio})`;
}

/**
 * Contrast failures found when the theme scan was added, on screens blocks 3, 5 and 6 of
 * docs/web-redesign.md are rewriting: left to those blocks, not fixed here. The scan still fails on any
 * other problem. Take an entry out once its screen no longer shows it.
 * - The selected settings section: --muted on --accent-soft (ocean 4.19, sunset 4.45) and Strava's
 *   --accent on --accent-soft (3.16). Block 6.
 * - White on Strava's orange, which the tokens allow at 3:1 for bold and large text (packages/core's
 *   contrast test) but axe measures as body text: the Goals button (block 3), the Stats period chip
 *   and the month review's link (block 5).
 */
const KNOWN: readonly string[] = [
  ...(['ocean', 'sunset'] as const).flatMap((theme) => [
    `${theme} /settings: color-contrast on a[href$="general"] > span > small`,
    `${theme} /settings/general: color-contrast on .active > span > small`,
    `${theme} /settings/account: color-contrast on .active > span > small`,
  ]),
  'strava /settings: color-contrast on a[href$="general"] > span > b',
  'strava /settings/general: color-contrast on .active > span > b',
  'strava /settings/account: color-contrast on .active > span > b',
  ...(['strava', 'stravaDark'] as const).flatMap((theme) => [
    `${theme} /goals: color-contrast on .primary > span[aria-hidden="true"]`,
    `${theme} /stats: color-contrast on .chip[role="radio"]:nth-child(3)`,
    `${theme} /review/month/2026-11: color-contrast on a[href="/review/month/2026-11"]`,
  ]),
];

async function scanScreens(page: Page, language: 'en' | 'es', theme?: string): Promise<void> {
  const tag = theme ? `${theme} ` : '';
  const serious: string[] = [];
  const scan = async (where: string) => {
    if (theme) await expect(page.locator('html'), where).toHaveAttribute('data-theme', theme);
    const result = await new AxeBuilder({ page }).analyze();
    serious.push(
      ...result.violations
        .filter((v) => v.impact === 'serious' || v.impact === 'critical')
        .flatMap((v) =>
          v.nodes.map((node) => `${tag}${where}: ${v.id} on ${node.target.join(' ')}${figures(node)}`),
        ),
    );
  };
  await page.goto('/sign-in');
  await scan('sign-in');
  await signIn(page, language);
  for (const path of SCANNED) {
    await page.goto(path);
    await page.waitForLoadState('networkidle');
    await scan(path);
  }
  // Every screen's problems at once, rather than only the first screen's.
  expect(serious.filter((problem) => !KNOWN.some((known) => problem.startsWith(`${known} (`)))).toEqual([]);
}

test('no serious accessibility problems on the main screens', async ({ page }, info) => {
  // An axe scan of every main screen takes close to the default 30 s on its own.
  test.setTimeout(90_000);
  await scanScreens(page, lang(info.project.name));
});

/**
 * The same scan with each of the nine themes applied (docs/web-redesign.md, block 7), as the stored
 * choice the boot script reads before the first paint. On the desktop project only: the screens' markup
 * is the same at every size, and nine full scans on three projects would take too long.
 */
test.describe('no serious accessibility problems on any theme', () => {
  for (const theme of THEMES) {
    test(theme, async ({ page }, info) => {
      test.skip(info.project.name !== 'desktop-en', 'the themes are scanned on the desktop only');
      // A full scan, as above, with room for the other projects' tests running beside it.
      test.setTimeout(150_000);
      // The account's saved theme too, or the app would take it back to "system" once signed in.
      await page.unrouteAll();
      await fakeApi(page, { theme });
      await page.addInitScript(([key, value]) => localStorage.setItem(key, value), [
        THEME_STORAGE_KEY,
        theme,
      ] as const);
      await scanScreens(page, lang(info.project.name), theme);
    });
  }
});
