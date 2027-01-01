import { QueryClient } from '@tanstack/react-query';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { App } from './App';
import { db, type Me } from './mocks/db';
import { server } from './mocks/node';
import { fail, json, route, type Res } from './mocks/route';
import { safeNext } from './next';
import { routes } from './router';

type Summary = Res<'/api/activities', 'get'>['items'][number];
type Detail = Res<'/api/activities/{activity_id}', 'get'>;

const ME: Me = {
  id: 1,
  email: 'runner@example.com',
  display_name: null,
  is_admin: true,
  totp_enabled: true,
  has_password: true,
  welcomed: true,
  google_linked: false,
};
const RUN: Summary = {
  id: 7,
  name: 'Morning run',
  sport: 'run',
  sub_sport: null,
  workout_type: null,
  source: 'garmin',
  start_utc: '2026-11-07T08:00:00Z',
  timezone: '+01:00',
  duration_s: 1800,
  moving_s: 1750,
  distance_m: 6000,
  ascent_m: 40,
  avg_hr: 150,
  avg_power: null,
  has_gps: true,
  route: null,
  photo: null,
  photos: 0,
  exercises: null,
  goals_reached: [],
};
const SETTINGS: Res<'/api/settings', 'get'> = {
  theme: 'system',
  language: null,
  units: 'metric',
  hr_max: null,
  hr_rest: null,
  hr_max_estimate: null,
  zone_model: 'max',
  lthr: null,
  ftp: null,
  privacy_zones: [],
  notifications: {
    activity: true,
    record: true,
    sync_error: true,
    garmin_key: true,
    estimate: true,
    import: true,
    health_reauth: true,
    weekly: true,
  },
  ai: { enabled: false, summaries: false, weekly: false },
};

/** An activity's detail: the summary and nothing else known about it. */
const detailOf = (summary: Summary, extra: Partial<Detail> = {}): Detail => ({
  ...summary,
  description: null,
  gear: null,
  photo_list: [],
  weather: null,
  edited_fields: [],
  original_format: null,
  strava_id: null,
  descent_m: null,
  max_hr: null,
  normalized_power: null,
  calories: null,
  training_effect: null,
  device: null,
  bbox: null,
  has_fit: false,
  imported_at: summary.start_utc,
  laps: [],
  splits: [],
  best_efforts: [],
  sets: [],
  metrics: null,
  route_group: null,
  segments: [],
  streams: null,
  ...extra,
});

const signedInAs = () => route('get', '/api/auth/me', () => json('/api/auth/me', 'get', ME));
const feed = (items: Summary[], next_cursor: string | null = null) =>
  route('get', '/api/activities', () => json('/api/activities', 'get', { items, next_cursor }));
const details = (...activities: Detail[]) =>
  route('get', '/api/activities/{activity_id}', ({ params }) => {
    const found = activities.find((a) => a.id === Number(params.activity_id));
    return found ? json('/api/activities/{activity_id}', 'get', found) : fail(404, 'Not Found');
  });

/** Records the requests: method, path and query. */
function record() {
  const calls: string[] = [];
  server.events.on('request:start', ({ request }) => {
    const url = new URL(request.url);
    calls.push(`${request.method} ${url.pathname}${url.search}`);
  });
  return calls;
}

function renderAt(path: string) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(<App queryClient={queryClient} router={router} />);
  return router;
}

describe('app skeleton', () => {
  afterEach(() => {
    localStorage.clear();
    delete document.documentElement.dataset.theme;
    server.events.removeAllListeners();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('sends visitors without a session to sign-in, keeping where they wanted to go', async () => {
    db.signedIn = false;
    const router = renderAt('/activities/7');
    expect(await screen.findByRole('heading', { name: 'Welcome back!' })).toBeInTheDocument();
    expect(screen.getByText('Your sports and health data, in your own Zankup')).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/sign-in');
    expect(router.state.location.search).toBe('?next=%2Factivities%2F7');
  });

  it('shows the feed to a signed-in user and loads more pages with the cursor', async () => {
    server.use(
      signedInAs(),
      route('get', '/api/activities', ({ request }) =>
        new URL(request.url).searchParams.get('cursor')
          ? json('/api/activities', 'get', {
              items: [{ ...RUN, id: 6, name: 'Older ride', sport: 'ride' }],
              next_cursor: null,
            })
          : json('/api/activities', 'get', { items: [RUN], next_cursor: 'abc' }),
      ),
    );
    const calls = record();
    renderAt('/activities');
    expect(await screen.findByText('Morning run')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Load more' }));
    expect(await screen.findByText('Older ride')).toBeInTheDocument();
    expect(calls).toContain('GET /api/activities?limit=30&cursor=abc');
    expect(screen.queryByRole('button', { name: 'Load more' })).not.toBeInTheDocument();
  });

  it('groups the feed by month with whole-month totals and filters by sport', async () => {
    server.use(
      signedInAs(),
      route('get', '/api/activities/months', ({ request }) =>
        json(
          '/api/activities/months',
          'get',
          new URL(request.url).searchParams.get('sport') === 'ride'
            ? [{ month: '2026-10', count: 1, distance_m: 40000, moving_s: 5400, ascent_m: 300 }]
            : [
                { month: '2026-11', count: 3, distance_m: 21400, moving_s: 7380, ascent_m: 120 },
                { month: '2026-10', count: 9, distance_m: 98000, moving_s: 30000, ascent_m: 900 },
              ],
        ),
      ),
      route('get', '/api/activities', ({ request }) =>
        json('/api/activities', 'get', {
          items:
            new URL(request.url).searchParams.get('sport') === 'ride'
              ? [{ ...RUN, id: 5, name: 'Long ride', sport: 'ride', start_utc: '2026-10-12T07:00:00Z' }]
              : [
                  RUN,
                  // 23:30 UTC on 31 October is November in its own time zone (+01:00)
                  { ...RUN, id: 6, name: 'Late run', start_utc: '2026-10-31T23:30:00Z' },
                  { ...RUN, id: 5, name: 'Long ride', sport: 'ride', start_utc: '2026-10-12T07:00:00Z' },
                ],
          next_cursor: null,
        }),
      ),
    );
    const calls = record();
    const router = renderAt('/activities');
    await screen.findByRole('link', { name: /Morning run/ });
    // The year's totals are under You, not repeated over the list.
    expect(screen.queryByRole('region', { name: 'In 2026' })).not.toBeInTheDocument();
    const months = screen.getAllByRole('heading', { level: 2 }).filter((h) => h.className === 'mhead');
    expect(months.map((h) => h.textContent)).toEqual([
      // November is in the title.
      'October 20269 activities · 98 km · 8 h 20 min',
    ]);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(/^November( 2026)?: 3 activities$/);
    expect(screen.getByText(/^21 km in 2 h 3 min\..*12 since 2026\.$/)).toBeInTheDocument();
    const run = screen.getByRole('link', { name: /Morning run/ });
    expect(run).toHaveTextContent('6.00 km');
    expect(run).toHaveTextContent('4:52 /km'); // 6 km in 29:10 moving
    expect(screen.getByRole('link', { name: /Long ride/ })).toHaveTextContent('km/h');

    await userEvent.click(screen.getByRole('button', { name: 'Ride' }));
    await waitFor(() => expect(screen.queryByText('Morning run')).not.toBeInTheDocument());
    expect(screen.getByRole('button', { name: 'Ride' })).toHaveAttribute('aria-pressed', 'true');
    expect(router.state.location.search).toBe('?sport=ride');
    expect(calls).toContain('GET /api/activities?limit=30&sport=ride');
    expect(calls).toContain('GET /api/activities/months?sport=ride');
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(/^October( 2026)?: 1 activity$/);
    expect(screen.getByRole('link', { name: /Long ride/ })).toHaveAttribute(
      'href',
      '/activities/5?sport=ride',
    );
  });

  it('says where the month before ended while this one is under way', async () => {
    const now = new Date();
    const month = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    const before = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    server.use(
      signedInAs(),
      feed([RUN]),
      route('get', '/api/activities/months', () =>
        json('/api/activities/months', 'get', [
          { month: month(now), count: 1, distance_m: 0, moving_s: 3600, ascent_m: 0 },
          { month: month(before), count: 5, distance_m: 50000, moving_s: 18000, ascent_m: 0 },
        ]),
      ),
    );
    renderAt('/activities');
    // No distance (only strength, say): the time alone.
    expect(
      await screen.findByText(/^1 h 0 min in all\. \w+( \d{4})? ended at 5 h 0 min\./),
    ).toBeInTheDocument();
  });

  it("shows each activity's effort, and on a desktop a preview of the one pointed at", async () => {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query === '(min-width: 1200px)',
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }));
    const ride: Summary = {
      ...RUN,
      id: 5,
      name: 'Long ride',
      sport: 'ride',
      start_utc: '2026-10-12T07:00:00Z',
    };
    const asked: string[] = [];
    server.use(
      signedInAs(),
      feed([RUN, ride]),
      route('get', '/api/stats/calendar', ({ request }) => {
        const query = new URL(request.url).searchParams;
        asked.push(`${query.get('from')} ${query.get('to')}`);
        const october = query.get('from') === '2026-10-01';
        return json('/api/stats/calendar', 'get', [
          {
            day: october ? '2026-10-12' : '2026-11-05',
            tsb: null,
            activities: [
              {
                id: october ? 5 : 7,
                sport: 'run',
                name: null,
                load: october ? 151.6 : 80,
                distance_m: null,
                moving_s: 60,
                start: '2026-10-12T07:00:00Z',
              },
            ],
          },
        ]);
      }),
    );
    const router = renderAt('/activities');
    const preview = within(await screen.findByRole('complementary', { name: 'Preview' }));
    expect(preview.getByRole('heading', { name: 'Morning run' })).toBeInTheDocument();
    const row = screen.getByRole('link', { name: /Long ride/ });
    await waitFor(() => expect(row).toHaveTextContent('Effort 152'));
    expect(asked.sort()).toEqual(['2026-10-01 2026-11-01', '2026-11-01 2026-12-01']);
    await userEvent.hover(row);
    expect(preview.getByRole('heading', { name: 'Long ride' })).toBeInTheDocument();
    expect(preview.getByText('152')).toBeInTheDocument();
    await userEvent.click(preview.getByRole('link', { name: 'See the activity' }));
    expect(router.state.location.pathname).toBe('/activities/5');
  });

  it('switches between the list and the calendar, both under Activities', async () => {
    server.use(signedInAs(), feed([RUN]));
    const router = renderAt('/activities');
    const view = async () => within(await screen.findByRole('navigation', { name: 'View' }));
    expect((await view()).getByRole('link', { name: 'List' })).toHaveAttribute('aria-current', 'page');
    await userEvent.click((await view()).getByRole('link', { name: 'Calendar' }));
    expect(await screen.findByRole('heading', { name: 'Training calendar' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/stats/calendar');
    expect((await view()).getByRole('link', { name: 'Calendar' })).toHaveAttribute('aria-current', 'page');
    const [sections] = screen.getAllByRole('navigation', { name: 'Main' });
    expect(sections?.querySelector('a.on')).toHaveTextContent('Feed');
    expect(document.querySelector('.crumb')).toBeNull();
    await userEvent.click((await view()).getByRole('link', { name: 'List' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/activities'));
  });

  it('opens an activity from the feed', async () => {
    server.use(signedInAs(), feed([RUN]), details(detailOf(RUN)));
    const router = renderAt('/activities');
    await userEvent.click(await screen.findByRole('link', { name: /Morning run/ }));
    expect(await screen.findByRole('heading', { name: 'Morning run' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/activities/7');
  });

  it('keeps the list as the screen on a desktop and steps through the activities from one', async () => {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query === '(min-width: 1024px)',
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }));
    const ride: Summary = {
      ...RUN,
      id: 5,
      name: 'Long ride',
      sport: 'ride',
      start_utc: '2026-10-12T07:00:00Z',
    };
    server.use(signedInAs(), feed([RUN, ride]), details(detailOf(RUN), detailOf(ride)));
    const router = renderAt('/activities');
    // Nothing opens by itself: the list is the screen.
    await userEvent.click(await screen.findByRole('link', { name: /Long ride/ }));
    expect(router.state.location.pathname).toBe('/activities/5');
    expect(document.querySelector('.feedwrap')).toHaveClass('detail');

    const bar = await screen.findByRole('navigation', { name: 'Activities' });
    expect(within(bar).getByText('Next').closest('[aria-disabled]')).toHaveAttribute('aria-disabled', 'true');
    await userEvent.click(within(bar).getByRole('link', { name: 'Previous: Morning run' }));
    expect(router.state.location.pathname).toBe('/activities/7');
    await userEvent.click(within(bar).getByRole('link', { name: 'Feed' }));
    expect(router.state.location.pathname).toBe('/activities');
    vi.unstubAllGlobals();
  });

  it('lays an activity out as the app: floating buttons on a phone, labelled buttons on a desktop', async () => {
    const n = 61;
    const streams = {
      t: Array.from({ length: n }, (_, i) => i * 10),
      dist: Array.from({ length: n }, (_, i) => i * 30),
      hr: Array.from({ length: n }, (_, i) => (i < 30 ? 120 : 170)),
    };
    const media = (width: number) =>
      vi.stubGlobal('matchMedia', (query: string) => ({
        matches:
          (query === '(max-width: 599px)' && width < 600) ||
          (query === '(min-width: 1200px)' && width >= 1200),
        media: query,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
      }));
    const api = () =>
      server.use(
        signedInAs(),
        feed([RUN]),
        details(detailOf(RUN, { streams: { series: ['t', 'dist', 'hr'], sample_count: n } })),
        route('get', '/api/activities/{activity_id}/streams', () =>
          json('/api/activities/{activity_id}/streams', 'get', streams),
        ),
      );

    // A phone: back, edit, share and photos float as icons; no labelled buttons beside the title.
    media(390);
    api();
    const router = renderAt('/activities');
    await userEvent.click(await screen.findByRole('link', { name: /Morning run/ }));
    // The page itself (its charts are articles too: fetched as the pointer reached the card, OS-1013,
    // they may already be drawn).
    const [detail] = await screen.findAllByRole('article');
    if (!detail) throw new Error('no detail');
    for (const name of ['Back', 'Edit', 'Share', 'Add photos'])
      expect(within(detail).getByRole('button', { name })).toHaveClass('floatbtn');
    expect(detail.querySelector('.dactions')).toBeNull();
    await userEvent.click(within(detail).getByRole('button', { name: 'Back' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/activities'));
    cleanup();
    vi.unstubAllGlobals();

    // A desktop: the heart-rate zones in their tab, the labelled buttons beside the title.
    media(1440);
    api();
    renderAt('/activities/7');
    const wide = await screen.findByRole('article');
    await userEvent.click(await within(wide).findByRole('tab', { name: 'Heart rate' }));
    expect(within(wide).getByRole('heading', { name: 'Heart rate zones' })).toBeInTheDocument();
    expect(within(wide).getByRole('button', { name: 'Edit' })).not.toHaveClass('floatbtn');
  });

  it('shows the detail: figures, route, zones, best efforts, laps and the file', async () => {
    const n = 61;
    const streams = {
      t: Array.from({ length: n }, (_, i) => i * 10),
      dist: Array.from({ length: n }, (_, i) => i * 30),
      alt: Array.from({ length: n }, (_, i) => 100 + i),
      hr: Array.from({ length: n }, (_, i) => (i < 30 ? 120 : 170)),
      lat: Array.from({ length: n }, (_, i) => 40 + i * 0.0001),
      lon: Array.from({ length: n }, () => -3.7),
    };
    server.use(
      signedInAs(),
      route('get', '/api/settings', () =>
        json('/api/settings', 'get', { ...SETTINGS, language: 'en', hr_max: 190, hr_max_estimate: 188 }),
      ),
      feed([RUN]),
      details(
        detailOf(RUN, {
          max_hr: 171,
          device: 'fēnix 6X Pro',
          has_fit: true,
          streams: { series: ['t', 'dist', 'alt', 'hr', 'lat', 'lon'], sample_count: n },
          laps: [
            {
              idx: 0,
              start_utc: RUN.start_utc,
              duration_s: 900,
              distance_m: 3000,
              avg_hr: 130,
              max_hr: 140,
              avg_power: null,
              ascent_m: 20,
              descent_m: 5,
            },
            {
              idx: 1,
              start_utc: RUN.start_utc,
              duration_s: 850,
              distance_m: 3000,
              avg_hr: 160,
              max_hr: 171,
              avg_power: null,
              ascent_m: 20,
              descent_m: 15,
            },
          ],
          splits: [],
          best_efforts: [
            { distance_key: '5k', distance_m: 5000, time_s: 1450, start_s: 0, start_distance_m: 0 },
          ],
        }),
      ),
      route('get', '/api/activities/{activity_id}/streams', () =>
        json('/api/activities/{activity_id}/streams', 'get', streams),
      ),
    );
    renderAt('/activities/7');
    const detail = await screen.findByRole('article');
    const kpis = within(detail);
    expect(await kpis.findByRole('heading', { name: 'Morning run' })).toBeInTheDocument();
    expect(detail).toHaveTextContent('fēnix 6X Pro');
    expect(kpis.getByText('6.00 km').previousElementSibling).toHaveTextContent('Distance');
    const open = async (name: string) => userEvent.click(await kpis.findByRole('tab', { name }));

    // One card per chart, each with its own footer (OS-907).
    await open('Pace');
    expect(kpis.getByRole('heading', { name: 'Pace' })).toBeInTheDocument();
    expect(kpis.getByRole('heading', { name: 'Grade-adjusted pace' })).toBeInTheDocument();
    expect(kpis.getByRole('heading', { name: 'Elevation' }).closest('article')).toHaveTextContent('Ascent');

    // Without WebGL (jsdom), the route's shape stands in for the map.
    expect(await kpis.findByText(/The map needs WebGL/)).toBeInTheDocument();
    // The metric chosen beside the map colours the route and draws the profile.
    expect(kpis.getByRole('group', { name: 'Colour by' })).toHaveTextContent('PaceHeart rateElevation');
    expect(kpis.getByRole('group', { name: 'Replay speed' })).toHaveTextContent('10×30×100×');

    await open('Heart rate');
    const hr = kpis.getByRole('heading', { name: 'Heart rate' }).closest('article');
    expect(hr).toHaveTextContent('Maximum171 bpm');
    const zones = kpis.getByRole('heading', { name: 'Heart rate zones' }).closest('section');
    // As the app's (#283): a thick bar per zone, the time beside it, the range on the right.
    expect(zones).toHaveTextContent('Z25:00114–132 bpm'); // 120 bpm, 300 s
    expect(zones).toHaveTextContent('Z45:00152–170 bpm'); // 170 bpm, 300 s
    await open('Compare');
    expect(kpis.getByRole('row', { name: /5 km 24:10 4:50 \/km/ })).toBeInTheDocument();
    await open('Laps');
    expect(kpis.getByRole('heading', { name: 'Laps' }).closest('section')).toHaveTextContent(
      '3.00 km15:005:00 /km',
    );
    expect(kpis.getByRole('link', { name: 'Download file' })).toHaveAttribute(
      'href',
      '/api/activities/7/fit',
    );
  });

  it("says when an activity does not exist or is someone else's", async () => {
    server.use(signedInAs(), details());
    renderAt('/activities/999');
    expect(await screen.findByRole('heading', { name: 'Nothing here' })).toBeInTheDocument();
  });

  it('has a not-found page inside the app', async () => {
    server.use(signedInAs());
    renderAt('/nowhere');
    expect(await screen.findByRole('heading', { name: 'Nothing here' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Search your activities' })).toHaveAttribute('href', '/search');
    expect(screen.getByRole('banner')).toBeInTheDocument();
  });

  it('signs out and goes back to sign-in', async () => {
    // The demo's logout signs out; until then, the session is this user's.
    server.use(
      route('get', '/api/auth/me', () =>
        db.signedIn ? json('/api/auth/me', 'get', ME) : fail(401, 'Not signed in'),
      ),
    );
    const calls = record();
    const router = renderAt('/profile?tab=account');
    expect(await screen.findByText('runner@example.com', { selector: 'b' })).toBeInTheDocument();
    await userEvent.click(await screen.findByRole('button', { name: 'Sign out' }));
    expect(await screen.findByRole('heading', { name: 'Welcome back!' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/sign-in');
    expect(calls).toContain('POST /api/auth/logout');
  });

  it('has every section in the header and the tab bar', async () => {
    server.use(signedInAs(), feed([RUN]));
    const router = renderAt('/');
    const [sections, tabbar] = await screen.findAllByRole('navigation', { name: 'Main' });
    if (!sections || !tabbar) throw new Error('missing navigation');
    const names = (nav: HTMLElement) => Array.from(nav.querySelectorAll('a')).map((a) => a.textContent);
    expect(names(sections)).toEqual(['Today', 'Feed', 'Fitness', 'Health']);
    expect(names(tabbar)).toEqual(names(sections));
    expect(sections.querySelector('a.on')?.textContent).toBe('Today');
    // Beside them, the notifications and You (and the Coach when there is a model), at every size.
    const header = within(screen.getByRole('banner'));
    expect(header.getByRole('link', { name: 'Notifications' })).toHaveAttribute('href', '/notifications');
    const you = header.getByRole('link', { name: /^You:/ });
    expect(you).toHaveAttribute('href', '/profile');
    expect(header.queryByRole('link', { name: 'Coach' })).not.toBeInTheDocument();

    await userEvent.click(within(tabbar).getByRole('link', { name: 'Feed' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/activities'));
    // The training calendar opens from Activities.
    expect(await screen.findByRole('link', { name: 'Calendar' })).toHaveAttribute('href', '/stats/calendar');
    // Search is reached from the search bar under the Activities title, and stays under Activities.
    await userEvent.type(await screen.findByRole('searchbox', { name: 'Search' }), 'hill{Enter}');
    await waitFor(() => expect(router.state.location.pathname).toBe('/search'));
    expect(router.state.location.search).toBe('?q=hill');
    await waitFor(() => expect(sections.querySelector('a.on')?.textContent).toBe('Feed'));

    // You and what opens from it mark the avatar, and no section.
    await userEvent.click(you);
    await waitFor(() => expect(router.state.location.pathname).toBe('/profile'));
    await waitFor(() => expect(you).toHaveAttribute('aria-current', 'page'));
    expect(sections.querySelector('a.on')).toBeNull();
    await userEvent.click(await screen.findByRole('link', { name: /^Settings/ }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/settings'));
    expect(you).toHaveAttribute('aria-current', 'page');
  });

  it('says in the header when Garmin last synced', async () => {
    const run = (status: 'success' | 'error', at: string) =>
      route('get', '/api/sync', () =>
        json('/api/sync', 'get', [
          {
            id: 1,
            trigger: 'cron',
            status,
            started_at: at,
            finished_at: at,
            new_count: 0,
            progress: { listed: 0, downloaded: 0, skipped: 0, window: 1, windows: 1 },
            pending_imports: 0,
            error: null,
          } as Res<'/api/sync', 'get'>[number],
        ]),
      );
    server.use(signedInAs(), run('success', new Date().toISOString()));
    renderAt('/activities');
    expect(await screen.findByRole('link', { name: /^Garmin up to date, \d/ })).toHaveAttribute(
      'href',
      '/sync',
    );
    cleanup();
    server.use(run('success', '2026-01-05T10:00:00Z'));
    renderAt('/activities');
    expect(await screen.findByRole('link', { name: /^Garmin last synced .*5/ })).toBeInTheDocument();
    cleanup();
    server.use(run('error', new Date().toISOString()));
    renderAt('/activities');
    expect(await screen.findByRole('link', { name: 'Garmin could not sync' })).toBeInTheDocument();
  });

  it("says notifications arrive in this browser, and puts Stats' calendar and heatmap in its header", async () => {
    server.use(signedInAs());
    renderAt('/settings');
    expect(await screen.findByText('In this browser, and which kinds')).toBeInTheDocument();
    cleanup();
    renderAt('/stats');
    const title = await screen.findByRole('heading', { name: 'Stats', level: 1 });
    const header = title.closest('.titlebar') as HTMLElement;
    expect(within(header).getByRole('link', { name: 'Calendar' })).toHaveAttribute('href', '/stats/calendar');
    expect(within(header).getByRole('link', { name: 'Heatmap' })).toHaveAttribute('href', '/stats/heatmap');
  });

  it('shows the way back to You above the screens under it', async () => {
    server.use(signedInAs());
    const router = renderAt('/stats');
    const back = await screen.findByRole('link', { name: 'You', current: false });
    expect(back).toHaveClass('crumb');
    await userEvent.click(back);
    await waitFor(() => expect(router.state.location.pathname).toBe('/profile'));
    await waitFor(() => expect(document.querySelector('.crumb')).toBeNull());
  });

  it('leads back to the screen each one was opened from, once', async () => {
    server.use(signedInAs());
    const cases: [string, string, string, string][] = [
      ['/review/month/2026-11', 'Stats', '/stats', 'always'],
      ['/stats/heatmap', 'Stats', '/stats', 'always'],
      ['/routes', 'Feed', '/activities', 'always'],
      ['/segments', 'Feed', '/activities', 'always'],
      ['/estimates', 'You', '/profile', 'always'],
      ['/settings/import', 'Settings', '/settings', 'always'],
      ['/settings/account', 'Settings', '/settings', 'compact'],
      ['/search', 'Feed', '/activities', 'always'],
      ['/settings', 'You', '/profile', 'always'],
    ];
    for (const [path, name, to, show] of cases) {
      renderAt(path);
      const crumbs = await waitFor(() => {
        const found = document.querySelectorAll('.crumb');
        if (!found.length) throw new Error(`no way back on ${path}`);
        return found;
      });
      expect(crumbs, path).toHaveLength(1);
      expect(crumbs[0], path).toHaveTextContent(name);
      expect(crumbs[0], path).toHaveAttribute('href', to);
      expect(crumbs[0]?.parentElement, path).toHaveClass(`show-${show}`);
      cleanup();
    }
  });

  it("picks the heatmap's sport from chips over the map", async () => {
    server.use(
      signedInAs(),
      route('get', '/api/stats/heatmap', () => json('/api/stats/heatmap', 'get', { routes: [] })),
    );
    const router = renderAt('/stats/heatmap');
    const sports = await screen.findByRole('group', { name: 'Sports' });
    await userEvent.click(within(sports).getByRole('button', { name: 'Ride' }));
    await waitFor(() => expect(router.state.location.search).toBe('?sport=ride'));
    await waitFor(() =>
      expect(within(sports).getByRole('button', { name: 'Ride' })).toHaveAttribute('aria-pressed', 'true'),
    );
  });

  it("opens an activity in the list's place and stays in Activities", async () => {
    server.use(signedInAs(), feed([RUN]), details(detailOf(RUN)));
    renderAt('/activities/7');
    expect(await screen.findByRole('heading', { name: 'Morning run' })).toBeInTheDocument();
    expect(document.querySelector('.feedwrap')).toHaveClass('detail'); // the detail takes the list's place
    for (const nav of screen.getAllByRole('navigation', { name: 'Main' })) {
      expect(nav.querySelector('a.on')).toHaveAttribute('href', '/activities'); // still in Activities
    }
  });

  it('picks a theme, applies it at once and saves it in the account', async () => {
    let saved: typeof SETTINGS.theme = 'system';
    server.use(
      signedInAs(),
      route('get', '/api/settings', () => json('/api/settings', 'get', { ...SETTINGS, theme: saved })),
      route('patch', '/api/settings', () => {
        saved = 'ocean';
        return json('/api/settings', 'patch', { ...SETTINGS, theme: saved });
      }),
    );
    const calls = record();
    renderAt('/settings/general');
    const ocean = await screen.findByRole('button', { name: 'Ocean' });
    expect(screen.getByRole('button', { name: /System/ })).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(ocean);
    expect(document.documentElement.dataset.theme).toBe('ocean');
    expect(localStorage.getItem('zankup-theme')).toBe('ocean');
    expect(ocean).toHaveAttribute('aria-pressed', 'true');
    await waitFor(() => expect(calls).toContain('PATCH /api/settings'));

    await userEvent.click(screen.getByRole('button', { name: /System/ }));
    expect(document.documentElement.dataset.theme).toBeUndefined();
    expect(localStorage.getItem('zankup-theme')).toBeNull();
  });

  it('follows the theme saved in the account from another device', async () => {
    localStorage.setItem('zankup-theme', 'light');
    server.use(
      signedInAs(),
      route('get', '/api/settings', () => json('/api/settings', 'get', { ...SETTINGS, theme: 'oled' })),
      feed([]),
    );
    renderAt('/');
    await waitFor(() => expect(document.documentElement.dataset.theme).toBe('oled'));
    expect(localStorage.getItem('zankup-theme')).toBe('oled');
  });

  it('only redirects to paths inside the app after signing in', () => {
    expect(safeNext('/activities/7')).toBe('/activities/7');
    expect(safeNext('https://evil.test')).toBe('/');
    expect(safeNext('//evil.test')).toBe('/');
    expect(safeNext(null)).toBe('/');
  });
});
