import { QueryClient } from '@tanstack/react-query';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { App } from './App';
import { db } from './mocks/db';
import { server } from './mocks/node';
import { fail, json, route, type Res } from './mocks/route';
import { routes } from './router';
import { AppError } from './routes/AppError';

type Welcome = Res<'/api/welcome', 'get'>;
type Run = Res<'/api/sync', 'get'>[number];

const heading = (name: string | RegExp) => screen.findByRole('heading', { level: 1, name });

function open(path: string, state?: Partial<Welcome>) {
  const now: Welcome = {
    done: true,
    missing: [],
    activities: false,
    importing: false,
    garmin: false,
    health: false,
    goal: false,
    ...state,
  };
  if (state) server.use(route('get', '/api/welcome', () => json('/api/welcome', 'get', { ...now })));
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<App router={router} queryClient={queryClient} />);
  return { now, router, queryClient };
}

const run = (over: Partial<Run>): Run => ({
  id: 1,
  trigger: 'cron',
  status: 'success',
  started_at: '2026-12-30T10:00:00Z',
  finished_at: '2026-12-30T10:01:00Z',
  new_count: 0,
  progress: {},
  pending_imports: 0,
  error: null,
  ...over,
});
const syncs = (...runs: Run[]) => route('get', '/api/sync', () => json('/api/sync', 'get', runs));
const REJECTED = run({ status: 'error', error: 'The Personal API rejected the key (HTTP 401)' });

const noHealth = () =>
  server.use(route('get', '/api/wellness/days', () => json('/api/wellness/days', 'get', [])));

describe('an account without data (OS-809)', () => {
  it('says on Today how to bring activities, until the first one arrives', async () => {
    noHealth();
    const { now, queryClient } = open('/', {});
    expect(await heading('Your training starts here')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Bring my history' })).toHaveAttribute(
      'href',
      '/welcome?step=activities',
    );
    now.activities = true;
    await queryClient.invalidateQueries({ queryKey: ['welcome'] });
    expect(await screen.findByRole('heading', { name: 'This week' })).toBeInTheDocument();
    expect(screen.queryByText('Your training starts here')).not.toBeInTheDocument();
  });

  it('says how much of the history has arrived', async () => {
    noHealth();
    server.use(
      syncs(
        run({
          status: 'running',
          trigger: 'initial',
          finished_at: null,
          progress: { window: 3, windows: 8 },
        }),
      ),
    );
    open('/', { garmin: true, importing: true });
    expect(await heading('Your first activity is on its way')).toBeInTheDocument();
    expect(await screen.findByRole('progressbar', { name: 'Garmin history' })).toHaveValue(0.375);
    expect(screen.getByText(/38 %\./)).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Meanwhile' })).toBeInTheDocument();
  });

  it('keeps syncing and the calendar at hand in an empty Activities', async () => {
    db.activities.length = 0;
    open('/activities', { garmin: true });
    expect(await heading('Your activities will go here')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Bring my history' })).toHaveAttribute(
      'href',
      '/settings/import',
    );
    expect(screen.getByRole('button', { name: 'Sync' })).toBeInTheDocument();
    expect(screen.queryByRole('search')).not.toBeInTheDocument();
  });

  it('has nothing but the way to start on Form, and its goals if there are any', async () => {
    open('/progress', { goal: true });
    expect(await heading('Training draws your fitness')).toBeInTheDocument();
    expect(await screen.findByRole('heading', { level: 2, name: /goals/i })).toBeInTheDocument();
  });

  it('says where health data can come from', async () => {
    noHealth();
    open('/health', { activities: true });
    expect(await heading('No health data yet')).toBeInTheDocument();
    const from = screen.getByRole('heading', { name: 'Where it can come from' }).closest('section');
    expect(within(from as HTMLElement).getAllByRole('listitem')).toHaveLength(3);
  });
});

describe('a Garmin key that no longer works', () => {
  it('says so in the header, and syncs again with a new one', async () => {
    const started = vi.fn();
    server.use(
      syncs(REJECTED),
      route('get', '/api/keys', () =>
        json('/api/keys', 'get', [
          { name: 'garmin', configured: true, source: 'app', last4: 'abcd', expires_on: '2020-12-29' },
        ]),
      ),
      route('put', '/api/keys/{name}', () =>
        json('/api/keys/{name}', 'put', {
          name: 'garmin',
          configured: true,
          source: 'app',
          last4: 'wxyz',
          expires_on: null,
        }),
      ),
      route('post', '/api/sync', () => {
        started();
        return Response.json(run({ id: 2, status: 'queued', finished_at: null }), { status: 202 });
      }),
    );
    open('/progress');
    await userEvent.click(await screen.findByRole('link', { name: 'Garmin stopped' }));
    expect(await heading('Garmin stopped syncing')).toBeInTheDocument();
    expect(screen.getByText(/Your key expired on December 29, 2020/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Renew and sync' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Paste the whole key.');
    expect(started).not.toHaveBeenCalled();
    await userEvent.type(screen.getByLabelText('Garmin key'), 'a-new-garmin-key');
    await userEvent.click(screen.getByRole('button', { name: 'Renew and sync' }));
    expect(await heading('Garmin is syncing again')).toBeInTheDocument();
    expect(started).toHaveBeenCalledOnce();
  });

  it('has nothing to renew after any other failure', async () => {
    server.use(syncs(run({ status: 'error', error: 'GET /activities: timed out' })));
    const { router } = open('/garmin-key');
    await waitFor(() => expect(router.state.location.pathname).toBe('/sync'));
    expect(screen.queryByRole('link', { name: 'Garmin stopped' })).not.toBeInTheDocument();
  });
});

describe('without an answer', () => {
  it('offers to try again when the app cannot open', async () => {
    let down = true;
    server.use(
      route('get', '/api/auth/me', () => (down ? fail(503, 'down') : json('/api/auth/me', 'get', db.user))),
    );
    open('/activities/999');
    expect(await heading('We could not load this')).toBeInTheDocument();
    down = false;
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await heading('Nothing here')).toBeInTheDocument();
  });
});

describe('a screen that throws', () => {
  it('says the data is safe and offers a way out', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const Broken = () => {
      throw new Error('boom');
    };
    const router = createMemoryRouter(
      [
        { path: '/', element: <Broken />, errorElement: <AppError lone /> },
        { path: '/activities', element: <h1>The list</h1> },
      ],
      { initialEntries: ['/'] },
    );
    render(<App router={router} queryClient={new QueryClient()} />);
    expect(await heading('This screen failed')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Reload' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('link', { name: 'Go to Activities' }));
    expect(await heading('The list')).toBeInTheDocument();
    vi.restoreAllMocks();
  });
});

describe('offline (OS-211)', () => {
  const online = (value: boolean) => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(value);
    act(() => void window.dispatchEvent(new Event(value ? 'online' : 'offline')));
  };
  afterEach(() => {
    online(true);
    vi.restoreAllMocks();
  });

  it('says from when what shows is, and asks the server itself on trying again', async () => {
    open('/progress');
    await screen.findByRole('banner');
    online(false);
    expect(await screen.findByText('You are offline.')).toBeInTheDocument();
    expect(screen.getByText(/The latest arrived at/)).toBeInTheDocument();
    let down = true;
    server.use(
      route('get', '/api/auth/me', () => (down ? Response.error() : json('/api/auth/me', 'get', db.user))),
    );
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Still offline.')).toBeInTheDocument();
    down = false;
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(screen.queryByText(/offline\./)).not.toBeInTheDocument());
  });
});
