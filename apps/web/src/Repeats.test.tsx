import { routesQuery } from '@zankup/core';
import { QueryClient } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';

import { api } from './api';
import { App } from './App';
import { server } from './mocks/node';
import { fail, json, route, type Res } from './mocks/route';
import { placesOf, yearsOf, type Time } from './repeats/data';
import { routes } from './router';

type Detail = Res<'/api/routes/{group_id}', 'get'>;
type Segment = Res<'/api/segments/{segment_id}', 'get'>;

/** Ten times: one a month, 1000 s at first and 10 s less each time but the last. */
const ACTIVITIES = Array.from({ length: 10 }, (_, i) => ({
  id: 100 + i,
  name: 'River loop',
  day: `${i < 5 ? 2025 : 2026}-0${(i % 5) + 1}-10`,
  moving_s: i === 9 ? 1000 : 1000 - 10 * i,
  distance_m: 5000,
  avg_hr: 150 + i,
}));
const loop = (id: number, activities = ACTIVITIES): Detail => {
  const best = [...activities].sort((a, b) => a.moving_s - b.moving_s)[0] as (typeof ACTIVITIES)[number];
  const latest = activities.at(-1) as (typeof ACTIVITIES)[number];
  return {
    id,
    sport: 'run',
    name: `Loop ${id}`,
    route: null,
    count: activities.length,
    best,
    latest,
    activities,
  };
};
const HILL: Segment = {
  id: 2,
  name: 'The hill',
  track: '',
  distance_m: 800,
  ascent_m: 40,
  efforts: 2,
  best_s: 230,
  history: [
    { activity_id: 5, activity_name: null, day: '2026-10-01', elapsed_s: 250, avg_hr: null, avg_power: 240 },
    { activity_id: 6, activity_name: null, day: '2026-11-01', elapsed_s: 230, avg_hr: 160, avg_power: null },
  ],
};

function withRoutes(all: Detail[]) {
  server.use(
    route('get', '/api/routes', () => json('/api/routes', 'get', all)),
    route('get', '/api/routes/{group_id}', ({ params }) => {
      const one = all.find((r) => String(r.id) === params.group_id);
      return one ? json('/api/routes/{group_id}', 'get', one) : fail(404, 'Route not found');
    }),
  );
}
function withSegments(all: () => Segment[]) {
  server.use(
    route('get', '/api/segments', () => json('/api/segments', 'get', all())),
    route('get', '/api/segments/{segment_id}', () => json('/api/segments/{segment_id}', 'get', HILL)),
  );
}
const client = () => new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 120_000 } } });
function open(path: string, queryClient = client()) {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(<App queryClient={queryClient} router={router} />);
  return router;
}
const heading = (name: string) => screen.findByRole('heading', { level: 1, name });

describe('your routes', () => {
  it('opens the first, with each time against the best, by date or by speed', async () => {
    withRoutes([loop(1), loop(2)]);
    open('/routes');
    expect(await heading('Loop 1: your best is 15:20')).toBeInTheDocument();
    const rows = () => screen.getAllByRole('row').slice(1);
    expect(rows()).toHaveLength(8);
    expect(rows()[0]).toHaveTextContent('16:40');
    expect(rows()[0]).toHaveTextContent('+1:20');
    expect(within(rows()[0] as HTMLElement).getByRole('link')).toHaveAttribute('href', '/activities/109');
    await userEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(rows()).toHaveLength(2);
    expect(screen.getByText('9 to 10 of 10')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Fastest' }));
    expect(rows()).toHaveLength(8);
    expect(rows()[0]).toHaveTextContent('Best');
    expect(screen.getByText('You take 0:32 less on average than in 2025.')).toBeInTheDocument();
  });

  it('shows any of the times with the slider, and the way to its activity', async () => {
    withRoutes([loop(1)]);
    open('/routes/1');
    const slider = await screen.findByRole('slider', { name: 'Pick a time' });
    expect(screen.getByRole('link', { name: 'Open the activity' })).toHaveAttribute(
      'href',
      '/activities/109',
    );
    fireEvent.change(slider, { target: { value: '8' } });
    expect(screen.getByRole('link', { name: 'Open the activity' })).toHaveAttribute(
      'href',
      '/activities/108',
    );
    expect(screen.getByText('Against your best').nextSibling).toHaveTextContent('Best');
  });

  it('picks another route, with the rest behind a button', async () => {
    withRoutes([1, 2, 3, 4, 5, 6].map((id) => loop(id)));
    const router = open('/routes/6');
    expect(await heading('Loop 6: your best is 15:20')).toBeInTheDocument();
    // The one open is among the few shown.
    expect(screen.getByRole('link', { name: /Loop 6/ })).toHaveAttribute('aria-current', 'true');
    expect(screen.queryByRole('link', { name: /Loop 4/ })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'See 2 more' }));
    await userEvent.click(screen.getByRole('link', { name: /Loop 4/ }));
    expect(await heading('Loop 4: your best is 15:20')).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/routes/4');
  });

  it('says so when there is none, and leaves the address of one that is gone', async () => {
    withRoutes([]);
    const router = open('/routes/9');
    expect(await heading('Repeat a route and it will show here')).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/routes');
    await userEvent.click(screen.getByRole('link', { name: 'Segments' }));
    await waitFor(() => expect(router.state.location.pathname).toMatch(/^\/segments/));
  });
});

describe('a list kept from before', () => {
  const kept = () => {
    const queryClient = client();
    queryClient.setQueryData(routesQuery(api).queryKey, [loop(1)]);
    return queryClient;
  };

  it('opens a route that is newer than it', async () => {
    withRoutes([loop(1), loop(2)]);
    const router = open('/routes/2', kept());
    expect(await heading('Loop 2: your best is 15:20')).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/routes/2');
  });

  it('keeps the address when it cannot be asked for again, and retries', async () => {
    withRoutes([loop(1), loop(2)]);
    let down = true;
    server.use(
      route('get', '/api/routes', () =>
        down ? fail(500, 'No') : json('/api/routes', 'get', [loop(1), loop(2)]),
      ),
    );
    const router = open('/routes/2', kept());
    const retry = await screen.findByRole('button', { name: 'Try again' });
    expect(router.state.location.pathname).toBe('/routes/2');
    down = false;
    await userEvent.click(retry);
    expect(await heading('Loop 2: your best is 15:20')).toBeInTheDocument();
  });
});

describe('your segments', () => {
  it('says when the last was the best, and deletes one only after asking', async () => {
    let all = [HILL];
    let refuse = true;
    withSegments(() => all);
    server.use(
      route('delete', '/api/segments/{segment_id}', () => {
        if (refuse) return fail(500, 'No');
        all = [];
        return new Response(null, { status: 204 });
      }),
    );
    const router = open('/segments/2');
    expect(await heading('The hill: the last was the best')).toBeInTheDocument();
    expect(screen.getByText('240 W')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Delete segment' }));
    await userEvent.click(screen.getByRole('button', { name: 'Keep it' }));
    await userEvent.click(screen.getByRole('button', { name: 'Delete segment' }));
    await userEvent.click(screen.getByRole('button', { name: 'Delete' }));
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    refuse = false;
    await userEvent.click(screen.getByRole('button', { name: 'Delete' }));
    expect(await heading('Mark a stretch and time every effort')).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/segments');
  });
});

describe('the figures', () => {
  const time = (day: string, seconds: number): Time => ({ activity: 1, day, seconds, hr: null, note: null });

  it('puts the fastest on top, by date, and copes with a single time or equal ones', () => {
    const [a, b, c] = placesOf([time('2026-01-01', 200), time('2026-01-11', 100), time('2026-01-21', 150)]);
    expect(a).toEqual({ x: 0, y: 94 });
    expect(b).toEqual({ x: 50, y: 6 });
    expect(c).toEqual({ x: 100, y: 50 });
    expect(placesOf([time('2026-01-01', 200)])).toEqual([{ x: 50, y: 50 }]);
  });

  it('means each year', () => {
    expect(yearsOf([time('2025-01-01', 100), time('2025-02-01', 200), time('2026-01-01', 120)])).toEqual([
      { year: '2025', mean: 150, count: 2 },
      { year: '2026', mean: 120, count: 1 },
    ]);
  });
});
