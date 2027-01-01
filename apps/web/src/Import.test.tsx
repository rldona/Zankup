import { QueryClient } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';

import { App } from './App';
import { server } from './mocks/node';
import { fail, json, route, type Res } from './mocks/route';
import { routes } from './router';

type Run = Res<'/api/sync', 'get'>[number];

const run = (extra: Partial<Run> = {}): Run => ({
  id: 1,
  trigger: 'cron',
  status: 'success',
  started_at: new Date().toISOString(),
  finished_at: new Date().toISOString(),
  new_count: 0,
  progress: {},
  pending_imports: 0,
  error: null,
  ...extra,
});

const activities = (count: number) =>
  route('get', '/api/profile/summary', () =>
    json('/api/profile/summary', 'get', {
      year: 2026,
      this_year: [],
      all_time: count ? [{ sport: 'run', count, distance_m: 1000, moving_s: 600, ascent_m: 0 }] : [],
      since: null,
      records: [],
      streak_weeks: 0,
      device: null,
    }),
  );
const garmin = (configured: boolean) =>
  route('get', '/api/sources', () =>
    json('/api/sources', 'get', [
      {
        kind: 'garmin',
        configured,
        key_expires_on: null,
        expiring_soon: false,
        token_expires_at: null,
        last_sync_at: null,
        last_error: null,
      },
    ]),
  );
const runs = (list: Run[]) => route('get', '/api/sync', () => json('/api/sync', 'get', list));

function open() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <App
      queryClient={queryClient}
      router={createMemoryRouter(routes, { initialEntries: ['/settings/import'] })}
    />,
  );
}
const title = async () => (await screen.findByRole('heading', { level: 1 })).textContent;

describe('import', () => {
  it('says the activities are up to date only after a good sync of the last day', async () => {
    server.use(activities(12), garmin(true), runs([run()]));
    open();
    expect(await title()).toBe('Your 12 activities are up to date');
    cleanup();
    server.use(runs([run({ status: 'error', error: 'Key expired' })]));
    open();
    expect(await title()).toBe('You have 12 activities');
    expect(screen.getByText(/Key expired/)).toBeInTheDocument();
    cleanup();
    server.use(runs([run({ started_at: '2026-01-05T10:00:00Z', finished_at: '2026-01-05T10:01:00Z' })]));
    open();
    expect(await title()).toBe('You have 12 activities');
    cleanup();
    server.use(activities(0));
    open();
    expect(await title()).toBe('Import');
  });

  it('syncs Garmin and loads its whole history, and offers neither without its key', async () => {
    const asked: unknown[] = [];
    server.use(
      activities(12),
      garmin(true),
      runs([run()]),
      route('post', '/api/sync', async ({ request }) => {
        asked.push(await request.json());
        return Response.json(run({ id: 2 }), { status: 202 });
      }),
    );
    open();
    await userEvent.click(await screen.findByRole('button', { name: 'Sync now' }));
    await waitFor(() => expect(asked).toEqual([{ history: false }]));
    await userEvent.click(screen.getByRole('button', { name: 'Load the whole history' }));
    await waitFor(() => expect(asked).toEqual([{ history: false }, { history: true }]));
    cleanup();
    server.use(garmin(false));
    open();
    expect(await title()).toBe('You have 12 activities');
    expect(screen.queryByRole('button', { name: 'Sync now' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Load the whole history' })).not.toBeInTheDocument();
  });

  it('tells how to get the files out of each place, and takes files dropped on it', async () => {
    const sent: unknown[] = [];
    server.use(
      activities(12),
      garmin(true),
      runs([]),
      route('post', '/api/imports', async ({ request }) => {
        sent.push(await request.json());
        return fail(413, 'Too large');
      }),
    );
    open();
    expect(await screen.findByRole('link', { name: "Open Strava's settings" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Garmin Connect' }));
    expect(screen.getByText('Wait for the email with the link.')).toBeInTheDocument();
    const box = screen.getByRole('button', { name: 'Choose files' }).parentElement as HTMLElement;
    fireEvent.drop(box, { dataTransfer: { files: [new File(['abc'], 'run.fit')] } });
    await waitFor(() => expect(sent).toEqual([{ filename: 'run.fit', size: 3 }]));
    expect(await screen.findByRole('alert')).toHaveTextContent('The upload failed');
  });

  it('does not call an upload cut short an import under way', async () => {
    server.use(
      activities(12),
      garmin(true),
      runs([]),
      route('get', '/api/imports', () =>
        json('/api/imports', 'get', [
          {
            id: 1,
            kind: null,
            status: 'uploading',
            filename: 'export.zip',
            size: 9_000_000,
            received: 4_194_304,
            total: 0,
            processed: 0,
            created: 0,
            merged: 0,
            skipped: 0,
            failed: 0,
            photos: 0,
            errors: [],
            error: null,
            created_at: '2026-12-01T10:00:00Z',
            finished_at: null,
          },
        ]),
      ),
    );
    open();
    expect(
      await screen.findByRole('heading', { name: 'The file has not fully arrived' }),
    ).toBeInTheDocument();
    expect(screen.queryByText('Importing your activities')).not.toBeInTheDocument();
  });
});
