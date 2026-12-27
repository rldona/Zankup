import { QueryClient } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import { createMemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';

import { App } from './App';
import { db } from './mocks/db';
import { server } from './mocks/node';
import { json, route, type Res } from './mocks/route';
import { routes } from './router';

function renderAt(path: string) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<App router={createMemoryRouter(routes, { initialEntries: [path] })} queryClient={queryClient} />);
}

/** The paths asked for, to check that nothing of the instance's was. */
function record() {
  const paths: string[] = [];
  server.events.on('request:start', ({ request }) => void paths.push(new URL(request.url).pathname));
  return paths;
}

// Each section with something of its own, to know it has loaded, and the instance's card on it.
const SECTIONS = [
  ['notifications', 'Notify me about', 'E-mail alerts'],
  ['data', 'Gear', 'Backups'],
  ['account', 'Sessions', 'Garmin'],
] as const;

describe('the admin role (OS-802)', () => {
  it.each(SECTIONS)('shows the instance settings of %s to the admin', async (section, _own, card) => {
    renderAt(`/settings/${section}`);
    expect(await screen.findByRole('heading', { name: card })).toBeInTheDocument();
  });

  it.each(SECTIONS)('hides the instance settings of %s from anyone else', async (section, own, card) => {
    db.user.is_admin = false;
    server.use(
      route('get', '/api/sources', () =>
        json('/api/sources', 'get', [
          {
            kind: 'garmin',
            configured: false,
            key_expires_on: null,
            expiring_soon: false,
            token_expires_at: null,
            last_sync_at: null,
            last_error: null,
          },
        ]),
      ),
    );
    const paths = record();
    renderAt(`/settings/${section}`);
    expect((await screen.findAllByText(own)).length).toBeGreaterThan(0);
    await waitFor(() => expect(paths).toContain('/api/auth/me'));
    if (section === 'account') await waitFor(() => expect(paths).toContain('/api/sources'));
    expect(screen.queryByRole('heading', { name: card })).not.toBeInTheDocument();
    expect(paths).not.toContain('/api/instance');
    expect(paths).not.toContain('/api/keys');
  });

  it('hides the Coach settings from someone without a key', async () => {
    db.user.is_admin = false;
    const off: Res<'/api/ai/status', 'get'> = {
      available: false,
      enabled: true,
      summaries: true,
      weekly: true,
      model: null,
      budget: null,
      sends: [],
      never_sends: [],
    };
    server.use(route('get', '/api/ai/status', () => json('/api/ai/status', 'get', off)));
    renderAt('/settings/ai');
    expect(await screen.findByRole('heading', { name: 'Connect an AI assistant (MCP)' })).toBeInTheDocument();
    expect(screen.queryByText(/Anthropic key/)).not.toBeInTheDocument();
  });
});
