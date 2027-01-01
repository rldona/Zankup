import { formatters } from '@zankup/core';
import { QueryClient } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { App } from './App';
import { server } from './mocks/node';
import { fail, json, route, type Res } from './mocks/route';
import { noticesOf } from './notices/data';
import { disablePush, enablePush, pushState } from './push';
import { routes } from './router';

vi.mock('./push', () => ({
  pushState: vi.fn(() => Promise.resolve('off')),
  enablePush: vi.fn(() => Promise.resolve('on')),
  disablePush: vi.fn(() => Promise.resolve('off')),
}));

type Event = Res<'/api/events', 'get'>[number];
type Settings = Res<'/api/settings', 'get'>;

const record = (
  id: number,
  day: string,
  activity_id: number,
  distance_key: string,
  time_s: number,
): Event => ({
  id,
  kind: 'record',
  payload: { activity_id, distance_key, time_s },
  created_at: `${day}T10:00:00Z`,
});
const EVENTS: Event[] = [
  record(9, '2026-10-20', 7, '1k', 293),
  record(8, '2026-10-20', 7, '5k', 1493),
  {
    id: 7,
    kind: 'estimate_up',
    payload: { kind: 'ftp', value: 235, previous: 221 },
    created_at: '2026-10-12T10:00:00Z',
  },
  { id: 6, kind: 'something_new', payload: {}, created_at: '2026-10-11T10:00:00Z' },
  record(5, '2026-09-01', 5, '1mile', 480),
  record(4, '2026-09-01', 5, '5k', 1510),
  record(3, '2026-08-01', 4, '5k', 1600),
];
const NOTIFICATIONS = {
  activity: true,
  record: true,
  sync_error: true,
  garmin_key: true,
  estimate: true,
  import: true,
  health_reauth: true,
  weekly: false,
};

function open(events: Event[] | null) {
  const patches: unknown[] = [];
  let notifications = NOTIFICATIONS;
  const settings = () =>
    ({
      theme: 'system',
      language: null,
      units: 'metric',
      hr_max: 190,
      hr_rest: 50,
      hr_max_estimate: 188,
      zone_model: 'max',
      lthr: null,
      ftp: null,
      privacy_zones: [],
      notifications,
      ai: { enabled: false, summaries: false, weekly: false },
    }) as Settings;
  server.use(
    route('get', '/api/events', () => (events ? json('/api/events', 'get', events) : fail(500, 'No'))),
    route('get', '/api/settings', () => json('/api/settings', 'get', settings())),
    route('patch', '/api/settings', async ({ request }) => {
      const body = await request.json();
      patches.push(body);
      notifications = { ...notifications, ...(body.notifications as typeof NOTIFICATIONS) };
      return json('/api/settings', 'patch', settings());
    }),
  );
  render(
    <App
      queryClient={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
      router={createMemoryRouter(routes, { initialEntries: ['/notifications'] })}
    />,
  );
  return patches;
}

afterEach(() => vi.clearAllMocks());

describe('notifications', () => {
  it('puts the latest on the band, the records of one activity together', async () => {
    open(EVENTS);
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Two records in the same activity' }),
    ).toBeInTheDocument();
    expect(screen.getByText('17 s less')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'See the activity' })).toHaveAttribute('href', '/activities/7');
    expect(screen.getByText('5 km, it was 25:10')).toBeInTheDocument();
    expect(screen.getByText('FTP, it was 221 W')).toBeInTheDocument();
  });

  it('filters by kind, and says so when there is none', async () => {
    open(EVENTS);
    const list = within(await screen.findByRole('region', { name: 'Notifications' }));
    expect(list.getAllByRole('heading', { level: 2 })).toHaveLength(4);
    await userEvent.click(list.getByRole('button', { name: 'Estimates' }));
    expect(list.getAllByRole('heading', { level: 2 })).toHaveLength(1);
    await userEvent.click(list.getByRole('button', { name: 'Load' }));
    expect(list.queryByRole('heading', { level: 2 })).not.toBeInTheDocument();
    expect(list.getByText('Nothing of this kind lately.')).toBeInTheDocument();
  });

  it('with nothing new, or when they do not load, still offers what to be told about', async () => {
    open([]);
    expect(await screen.findByRole('heading', { level: 1, name: 'Nothing new for now' })).toBeInTheDocument();
    expect(await screen.findByRole('switch', { name: 'New records' })).toBeInTheDocument();
  });

  it('does not say there is nothing new when they fail to load', async () => {
    open(null);
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.queryByText('Nothing new for now')).not.toBeInTheDocument();
  });

  it('turns this browser on and off, and each kind', async () => {
    const patches = open(EVENTS);
    const here = await screen.findByRole('switch', { name: 'Notify me in this browser' });
    await waitFor(() => expect(here).toBeEnabled());
    await userEvent.click(here);
    await waitFor(() => expect(here).toBeChecked());
    expect(enablePush).toHaveBeenCalledOnce();
    expect(screen.getByRole('button', { name: 'Send a test' })).toBeInTheDocument();
    await userEvent.click(here);
    await waitFor(() => expect(here).not.toBeChecked());
    expect(disablePush).toHaveBeenCalledOnce();

    await userEvent.click(screen.getByRole('switch', { name: 'New records' }));
    await waitFor(() => expect(patches).toEqual([{ notifications: { ...NOTIFICATIONS, record: false } }]));
    await waitFor(() => expect(screen.getByRole('switch', { name: 'New records' })).not.toBeChecked());
  });

  it('explains why a browser cannot be turned on', async () => {
    vi.mocked(pushState).mockResolvedValueOnce('denied');
    open(EVENTS);
    expect(await screen.findByText(/blocked/)).toBeInTheDocument();
    expect(screen.getByRole('switch', { name: 'Notify me in this browser' })).toBeDisabled();
  });

  it('compares a record with the one it beat, and hides mile records with kilometres', () => {
    const notices = noticesOf(EVENTS, formatters({ units: 'metric', locale: 'en' }));
    expect(notices.map((n) => n.figures.map((f) => [f.name, f.before, f.gain]))).toEqual([
      [
        ['1 km', null, null],
        ['5 km', '25:10', '17 s'],
      ],
      [['FTP', '221 W', null]],
      [['5 km', '26:40', '1:30']],
      [['5 km', null, null]],
    ]);
  });
});
