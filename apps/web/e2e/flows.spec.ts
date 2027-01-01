import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

import { fakeApi, signIn, word } from './api';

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
  await expect(page.getByRole('link', { name: /Morning run/ })).toBeVisible();
  await expect(page.getByRole('link', { name: /Hill ride/ }).first()).toBeVisible();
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
  // The metric chosen beside the map colours the route and draws the profile.
  await expect(detail.getByRole('group', { name: w('activity.colourBy') })).toBeVisible();
  // Dragging over the profile picks a section.
  await detail.getByRole('button', { name: w('activity.pickSection') }).click();
  const plot = detail.locator('.aplot');
  await plot.scrollIntoViewIfNeeded();
  const box = await plot.boundingBox();
  if (!box) throw new Error('no profile');
  await page.mouse.move(box.x + box.width * 0.2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.6, box.y + box.height / 2, { steps: 4 });
  await page.mouse.up();
  await expect(detail.getByText(w('activity.section'), { exact: true })).toBeVisible();
  await expect(detail.getByRole('button', { name: w('segments.save') })).toBeVisible();
  // Each part in its tab.
  await detail.getByRole('tab', { name: w('activity.laps') }).click();
  await expect(detail.getByRole('heading', { name: w('activity.laps') })).toBeVisible();
  await detail.getByRole('tab', { name: w('metric.hr') }).click();
  await expect(detail.getByRole('heading', { name: w('activity.zones') })).toBeVisible();
  // Charts load when they come near the screen (OS-215), one card each (OS-907).
  await detail.locator('.chartcard').first().scrollIntoViewIfNeeded();
  await expect(detail.locator('.chartcard svg').first()).toBeVisible();
  // Switching the theme with the charts drawn redraws them in the new colours: the activity stays.
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(detail.getByRole('heading', { name: 'Morning run' })).toBeVisible();
  await expect(detail.locator('.chartcard svg').first()).toBeVisible();
  await page.emulateMedia({ colorScheme: 'light' });
  // On a phone the activity is pushed over the feed, as on the app: no tab bar, and back, edit, share
  // and photos float over the page.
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
    .getByRole('link', { name: w('nav.today'), exact: true })
    .filter({ visible: true })
    .first()
    .click();
  await expect(page.getByRole('heading', { name: w('week.title'), exact: true })).toBeVisible();
});

test('the frame: tab bar on a phone, the sections in the header from 600 px, one header, no sideways scroll', async ({
  page,
}, info) => {
  const w = (key: string) => word(lang(info.project.name), key);
  await signIn(page, lang(info.project.name));
  const width = page.viewportSize()?.width ?? 0;
  const tabbar = page.locator('nav.tabbar');
  const sections = page.locator('header.topbar nav');
  await expect(page.locator('header.topbar')).toBeVisible();
  for (const path of ['/', '/activities', '/health', '/goals', '/profile', '/stats']) {
    await page.goto(path);
    await page.waitForLoadState('networkidle');
    if (width < 600) {
      await expect(tabbar).toBeVisible();
      await expect(sections).toBeHidden();
    } else {
      await expect(sections).toBeVisible();
      await expect(tabbar).toBeHidden();
    }
    // One title per screen: the frame's header has none.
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
    const profile = page.locator('.youpage .wrap').first();
    await expect(profile).toBeVisible();
    const box = await profile.boundingBox();
    expect(box?.width).toBeLessThanOrEqual(1360);
  }
});

test('Activities: figures in columns where they fit, a preview on a desktop, and the calendar', async ({
  page,
}, info) => {
  const w = (key: string) => word(lang(info.project.name), key);
  const width = page.viewportSize()?.width ?? 0;
  await signIn(page, lang(info.project.name));
  await page.goto('/activities');
  const row = page.locator('.feedrow', { hasText: 'Morning run' }).first();
  await expect(row).toBeVisible();
  // The distance always; the pace only where there is a column for it.
  await expect(row.locator('.fdist')).toBeVisible();
  await expect(row.locator('.frate')).toBeVisible({ visible: width >= 834 });
  const preview = page.getByRole('complementary', { name: w('feed.preview') });
  await expect(preview).toBeVisible({ visible: width >= 1200 });
  if (width >= 1200) {
    await page.locator('.feedrow', { hasText: 'Hill ride' }).first().hover();
    await expect(preview.getByRole('heading', { name: 'Hill ride' })).toBeVisible();
  }
  await page
    .getByRole('navigation', { name: w('feed.view') })
    .getByRole('link', { name: w('stats.calendar') })
    .click();
  await expect(page).toHaveURL(/\/stats\/calendar$/);
  await expect(page.getByRole('heading', { name: w('calendar.title') })).toBeVisible();
});

test('Today: the day in one sentence, the week and the three columns at every size', async ({
  page,
}, info) => {
  const w = (key: string) => word(lang(info.project.name), key);
  await signIn(page, lang(info.project.name));
  await page.goto('/');
  const readiness = page.getByRole('region', { name: w('health.readiness') });
  await expect(readiness.locator('.score b')).toHaveText('73');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(w('today.ready.good'));
  await expect(page.getByRole('heading', { name: w('today.goals') })).toBeVisible();
  // Monday's run and ride, then the days still to come; on a Sunday none is left.
  const days = page.locator('.weekwave ol');
  await expect(days.getByRole('link', { name: /Morning run, Hill ride/ })).toBeVisible();
  await expect(days.locator('li')).toHaveCount(7);
  if (new Date().getDay() !== 0) await expect(days.locator('li.future').last()).toContainText(/\d/);
  // No day's name runs into the next one's, whatever the width.
  const boxes = await days
    .locator('.dayname')
    .evaluateAll((names) =>
      names.map((n) => n.getBoundingClientRect()).map(({ left, right }) => ({ left, right })),
    );
  boxes.slice(1).forEach((box, i) => expect(box.left).toBeGreaterThan(boxes[i]?.right ?? 0));
});

test('Health, Goals and You: the period segmented, labelled buttons, open charts, hidden data', async ({
  page,
}, info) => {
  const w = (key: string) => word(lang(info.project.name), key);
  const width = page.viewportSize()?.width ?? 0;
  await signIn(page, lang(info.project.name));

  // Health: last night in the band, the period and the figures over it, read with the arrow keys.
  await page.goto('/health');
  const periods = page.getByRole('group', { name: w('stats.period') });
  await periods.getByRole('button', { name: w('health.period.90') }).click();
  await expect(page).toHaveURL(/days=90/);
  await expect(page.getByRole('img', { name: w('health.stagesLabel') })).toBeVisible();
  await expect(page.getByRole('heading', { name: w('health.hrv'), exact: true })).toBeVisible();
  const hrv = page.getByRole('slider', { name: `${w('health.hrv')}, ${w('form.day')}` });
  const latest = await hrv.getAttribute('aria-valuetext');
  await hrv.press('ArrowLeft');
  await expect(hrv).not.toHaveAttribute('aria-valuetext', latest ?? '');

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
    .locator('.youpage .tablescroll td')
    .evaluateAll((cells) => cells.filter((c) => c.getClientRects().length > 1).length);
  expect(wraps).toBe(0);
});

test('Stats, the Coach and Settings at every size', async ({ page }, info) => {
  const w = (key: string) => word(lang(info.project.name), key);
  const width = page.viewportSize()?.width ?? 0;
  await signIn(page, lang(info.project.name));

  // Stats: the calendar and the heatmap in the header; on a desktop the cards in rows of equal height.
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
    const [a, b] = await page
      .locator('.statgrid > .panel')
      .evaluateAll((cards) => cards.slice(0, 2).map((c) => c.getBoundingClientRect()));
    expect(a?.top).toBe(b?.top);
    expect(a?.height).toBe(b?.height);
  }

  // The Coach: the weekly report on top, the conversation under it.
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
  const weekly = page.getByText(w('weekly.none'));
  const chat = page.getByRole('textbox', { name: w('coach.placeholder') });
  await expect(chat).toBeVisible();
  const [top, bottom] = [await weekly.boundingBox(), await chat.boundingBox()];
  expect(bottom?.y ?? 0).toBeGreaterThan(top?.y ?? 0);
  await expect(page.getByRole('heading', { name: w('coach.title'), level: 1 })).toBeVisible();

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
    ['/routes', 'nav.feed'],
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
  // The heatmap: the sports over a map that fills the rest of the screen, the routes counted at its foot.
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
  await expect(page.locator('main a.tap').first()).toBeVisible();
  // Everything above in place, its fonts too: what arrives later moves the page under the scroll.
  await expect(page.locator('main .skeleton, main [aria-busy="true"]')).toHaveCount(0);
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  const top = () => main.evaluate((m) => m.scrollTop);
  const target = await main.evaluate((m) => {
    m.scrollTop = Math.min(400, m.scrollHeight - m.clientHeight);
    return m.scrollTop;
  });
  expect(target).toBeGreaterThan(0);
  // A link lower down, then the browser's back. Clicked in place: Playwright would scroll it in view.
  const card = page.locator('main a[href="/progress/zones"]');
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

test('no serious accessibility problems on the main screens', async ({ page }, info) => {
  // An axe scan of every main screen takes close to the default 30 s on its own.
  test.setTimeout(90_000);
  await page.goto('/sign-in');
  const scan = async (where: string) => {
    const result = await new AxeBuilder({ page }).analyze();
    const serious = result.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
    expect(serious.map((v) => `${where}: ${v.id} (${v.nodes.length})`)).toEqual([]);
  };
  await scan('sign-in');
  await signIn(page, lang(info.project.name));
  for (const path of [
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
  ]) {
    await page.goto(path);
    await page.waitForLoadState('networkidle');
    await scan(path);
    // An activity shows one of its parts at a time: the others too.
    if (path === '/activities/7')
      for (const tab of await page.getByRole('tab').all()) {
        await tab.click();
        await scan(`${path} ${await tab.textContent()}`);
      }
  }
});

test('a new account sees how to start, and samples in Stats (OS-809)', async ({ page }, info) => {
  const w = (key: string) => word(lang(info.project.name), key);
  const nothing = { activities: false, importing: false, garmin: false, health: false, goal: false };
  await page.route('**/api/welcome', (route) =>
    route.fulfill({ json: { done: true, missing: [], ...nothing } }),
  );
  await page.goto('/sign-in');
  await signIn(page, lang(info.project.name));
  for (const [path, title] of [
    ['/', 'first.title'],
    ['/progress', 'empty.form.title'],
    ['/nowhere', 'notFound.title'],
    ['/stats', 'nav.stats'],
  ] as const) {
    await page.goto(path);
    await expect(page.getByRole('heading', { name: w(title) })).toBeVisible();
    const { violations } = await new AxeBuilder({ page }).analyze();
    const serious = violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
    expect(serious.map((v) => `${path}: ${v.id}`)).toEqual([]);
  }
  await expect(page.getByRole('button', { name: w('sample.enable') })).toHaveCount(3);
  await page
    .getByRole('button', { name: w('sample.enable') })
    .first()
    .click();
  await expect(page.getByRole('dialog', { name: w('sample.activities.title') })).toBeVisible();
});
