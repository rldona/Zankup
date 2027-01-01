import { QueryClient } from '@tanstack/react-query';
import { cleanup, render, screen, within } from '@testing-library/react';
import { createMemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';

import { App } from './App';
import { dayArches } from './home/wave';
import { db } from './mocks/db';
import { server } from './mocks/node';
import { json, route, type Res } from './mocks/route';
import { routes } from './router';

type Activity = Res<'/api/activities', 'get'>['items'][number];
const DAY = 24 * 60 * 60 * 1000;
const at = (daysAgo: number) => new Date(Date.now() - daysAgo * DAY).toISOString();
const isoDay = (daysAgo: number) => {
  const d = new Date(Date.now() - daysAgo * DAY);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
/** The machine's UTC offset on that date, as the API gives it: "+01:00". */
const offset = (date: Date) => {
  const minutes = -date.getTimezoneOffset();
  const abs = Math.abs(minutes);
  return `${minutes < 0 ? '-' : '+'}${String(Math.floor(abs / 60)).padStart(2, '0')}:${String(abs % 60).padStart(2, '0')}`;
};
const activity = (id: number, name: string, daysAgo: number): Activity => ({
  id,
  name,
  sport: 'run',
  sub_sport: null,
  source: 'garmin',
  start_utc: at(daysAgo),
  // The machine's own offset, as "today" is: with none, the day would be UTC's (wrong after midnight).
  timezone: offset(new Date(Date.now() - daysAgo * DAY)),
  duration_s: 3600,
  moving_s: 3500,
  distance_m: 10000,
  ascent_m: 80,
  avg_hr: 150,
  avg_power: null,
  has_gps: false,
  route: null,
  photo: null,
  photos: 0,
});

/** The feed, the day's steps, an FTP of 280 W at 70 kg and a fresh form; the rest is the demo athlete's. */
function useFixtures(items: Activity[]) {
  db.user.weight_kg = 70;
  server.use(
    route('get', '/api/activities', () => json('/api/activities', 'get', { items, next_cursor: null })),
    route('get', '/api/wellness/days', ({ request }) =>
      // As the API: health days stop before `end` (exclusive), so asking up to today leaves today out.
      (new URL(request.url).searchParams.get('end') ?? '') <= isoDay(0)
        ? json('/api/wellness/days', 'get', [])
        : json('/api/wellness/days', 'get', [
            {
              day: isoDay(0),
              sleep: null,
              resting_hr: null,
              hrv: null,
              spo2: null,
              respiration: null,
              steps: { value: 4321, source: 'garmin', others: [] },
              tsb: null,
              readiness: null,
            },
          ]),
    ),
    route('get', '/api/stats/estimates', () =>
      json('/api/stats/estimates', 'get', [
        { kind: 'ftp', value: 280, method: 'curve', day: isoDay(0), sources: [], history: [] },
      ]),
    ),
    route('get', '/api/stats/fitness', () =>
      json('/api/stats/fitness', 'get', [{ day: isoDay(0), load: 0, ctl: 49, atl: 36, tsb: 13 }]),
    ),
  );
}

function renderHome() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<App queryClient={queryClient} router={createMemoryRouter(routes, { initialEntries: ['/'] })} />);
}

const v = (value: number) => ({ value, source: 'garmin' as const, others: [] });
type Day = Res<'/api/wellness/days', 'get'>[number];
/** A day with its night, HRV and resting heart rate, and the readiness they give. */
const healthDay = (daysAgo: number, hrv: number, score: number | null): Day => ({
  day: isoDay(daysAgo),
  sleep: {
    source: 'garmin',
    others: [],
    start_utc: `${isoDay(daysAgo)}T00:00:00Z`,
    end_utc: `${isoDay(daysAgo)}T07:10:00Z`,
    utc_offset_s: 0,
    asleep_s: 7 * 3600,
    awake_s: 600,
    light_s: 4 * 3600,
    deep_s: 3600,
    rem_s: 2 * 3600,
    score: 86,
  },
  resting_hr: v(49),
  hrv: v(hrv),
  spo2: null,
  respiration: null,
  steps: null,
  tsb: -4,
  readiness: score == null ? null : { score, hrv: 70, resting_hr: 64, sleep: 86, form: 54 },
});
const healthDays = (days: Day[]) =>
  server.use(route('get', '/api/wellness/days', () => json('/api/wellness/days', 'get', days)));

describe('Today (OS-904)', () => {
  it('sums the day up from the readiness, the night, the HRV and what is already done', async () => {
    useFixtures([activity(2, 'Evening run', 0), activity(1, 'Morning run', 0)]);
    healthDays([...Array.from({ length: 6 }, (_, i) => healthDay(6 - i, 60, 65)), healthDay(0, 65, 70)]);
    renderHome();
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Ready to train, without pushing' }),
    ).toBeInTheDocument();
    expect(screen.getByText(/You slept 7 h 0 min\. Your HRV is 65 ms, 5 above/)).toBeInTheDocument();
    const readiness = within(screen.getByRole('region', { name: 'Readiness' }));
    expect(readiness.getByText('70', { selector: 'b' })).toBeInTheDocument();
    expect(readiness.getByText('49 resting')).toBeInTheDocument();
    expect(await screen.findByRole('heading', { name: 'Last night, 86 for sleep' })).toBeInTheDocument();
  });

  it.each([
    [85, 'Ready to push'],
    [50, 'Better something easy today'],
    [30, 'Today your body asks for rest'],
  ])('with a readiness of %i says "%s"', async (score, title) => {
    useFixtures([]);
    healthDays([healthDay(0, 60, score)]);
    renderHome();
    expect(await screen.findByRole('heading', { level: 1, name: title })).toBeInTheDocument();
  });

  it("does without a readiness: no figure, and yesterday's is not passed off as today's", async () => {
    useFixtures([]);
    healthDays([healthDay(1, 60, 90)]);
    renderHome();
    expect(await screen.findByRole('heading', { name: /^Sleep on / })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Readiness' })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Ready to push' })).not.toBeInTheDocument();
  });

  it("shows the last activity with its figures, and the day's others", async () => {
    useFixtures([activity(2, 'Evening run', 0), activity(1, 'Morning run', 0)]);
    renderHome();
    const title = await screen.findByRole('heading', { name: 'Evening run, today' });
    const last = within(title.closest('article') as HTMLElement);
    expect(last.getByText('10.00 km')).toBeInTheDocument();
    expect(last.getByText('5:50 /km')).toBeInTheDocument();
    expect(last.getByRole('link', { name: 'See the activity' })).toHaveAttribute('href', '/activities/2');
    expect(last.getByRole('link', { name: 'Morning run' })).toHaveAttribute('href', '/activities/1');
  });

  it('names the day of an older activity', async () => {
    useFixtures([activity(1, 'Old run', 3)]);
    renderHome();
    expect(await screen.findByRole('heading', { name: /^Old run, \d|^Old run, \w+ \d/ })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: /today|yesterday/ })).not.toBeInTheDocument();
  });

  it('follows the goals, and offers the first one when there is none', async () => {
    useFixtures([]);
    renderHome();
    const goals = (await screen.findByRole('heading', { name: 'Your goals' })).closest('article');
    expect(within(goals as HTMLElement).getByText('Run this week')).toBeInTheDocument();
    cleanup();
    server.use(route('get', '/api/goals', () => json('/api/goals', 'get', [])));
    renderHome();
    expect(await screen.findByRole('link', { name: 'Add goal' })).toHaveAttribute('href', '/goals?new=1');
  });

  it('points at gear past its limit and at a missing max heart rate', async () => {
    useFixtures([]);
    const shoes = (id: number, name: string, over_limit: boolean): Res<'/api/gear', 'get'>[number] => ({
      id,
      kind: 'shoe',
      name,
      brand: null,
      model: null,
      sports: ['run'],
      initial_m: 0,
      limit_m: 500_000,
      retired: false,
      habitual: false,
      distance_m: over_limit ? 695_000 : 100_000,
      activities: 10,
      moving_s: 0,
      first_used: null,
      last_used: null,
      over_limit,
    });
    server.use(
      route('get', '/api/gear', () =>
        json('/api/gear', 'get', [shoes(1, 'Race shoes', true), shoes(2, 'Daily shoes', false)]),
      ),
    );
    renderHome();
    const review = within(await screen.findByRole('region', { name: 'To review' }));
    expect(
      await review.findByRole('link', { name: /Race shoes is past its limit.*695 km.*500 km/ }),
    ).toHaveAttribute('href', '/gear');
    expect(review.queryByRole('link', { name: /Daily shoes/ })).not.toBeInTheDocument();
    expect(await review.findByRole('link', { name: /max heart rate is missing/ })).toHaveAttribute(
      'href',
      '/settings/heart',
    );
  });

  it("draws the week: each day's sports, today, the days to come and the usual week", async () => {
    const week = (moving_s: number): Res<'/api/week', 'get'>['this_week'] => ({
      week_start: isoDay(7),
      count: 3,
      distance_m: 30000,
      moving_s,
      ascent_m: 200,
    });
    useFixtures([]);
    server.use(
      route('get', '/api/week', () =>
        json('/api/week', 'get', {
          today: isoDay(0),
          days: [
            {
              date: isoDay(1),
              activities: [
                { id: 7, sport: 'run', name: 'Morning run' },
                { id: 8, sport: 'ride', name: 'Hill ride' },
              ],
            },
            { date: isoDay(0), activities: [] },
            { date: isoDay(-1), activities: [] },
          ],
          this_week: week(5400),
          previous: [week(10800), week(10800)],
          streak_weeks: 0,
          records: [],
        }),
      ),
    );
    renderHome();
    const card = (await screen.findByRole('heading', { name: 'This week' })).closest('section');
    if (!card) throw new Error('no week');
    // Yesterday: both activities named, their sports drawn, leading to the first.
    const done = within(card).getByRole('link', { name: /Morning run, Hill ride/ });
    expect(done).toHaveAttribute('href', '/activities/7');
    expect(done.querySelectorAll('.daysports svg')).toHaveLength(2);
    // Today and tomorrow, by name and number.
    expect(card.querySelector('li.today')).toHaveTextContent(`Today ${new Date().getDate()}`);
    expect(card.querySelector('li.future')).toHaveTextContent(String(new Date(Date.now() + DAY).getDate()));
    // Half a usual week, and no streak to show.
    expect(within(card).getByText('1 h 30 min of your usual 3 h 0 min')).toBeInTheDocument();
    expect(within(card).getByText('One day left.')).toBeInTheDocument();
  });
});

describe('the week as a wave', () => {
  it('joins the days done and the ones to come at the same point', () => {
    expect(dayArches(0, 7)).toMatch(/^M0 296 .* V296$/);
    for (let day = 1; day < 7; day++) {
      expect(dayArches(0, day)).toMatch(new RegExp(` ${day * 200} \\d+ V210$`));
      expect(dayArches(day, 7)).toMatch(new RegExp(`^M${day * 200} 210 `));
    }
  });
});
