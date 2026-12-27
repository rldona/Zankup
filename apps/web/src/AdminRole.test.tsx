import { QueryClient } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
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

const NO_GARMIN: Res<'/api/sources', 'get'> = [
  {
    kind: 'garmin',
    configured: false,
    key_expires_on: null,
    expiring_soon: false,
    token_expires_at: null,
    last_sync_at: null,
    last_error: null,
  },
];

describe('the admin role (OS-802)', () => {
  it('shows the instance settings to the admin', async () => {
    renderAt('/settings/data');
    expect(await screen.findByRole('heading', { name: 'Backups' })).toBeInTheDocument();
  });

  it('shows the admin how much room each person takes (OS-811)', async () => {
    renderAt('/settings/data');
    const storage = await screen.findByRole('region', { name: 'Storage' });
    const [first, second] = within(storage).getAllByRole('listitem') as [HTMLElement, HTMLElement];
    expect(first).toHaveTextContent('910 MB');
    expect(second).toHaveTextContent('ana@example.com');
    expect(second).toHaveTextContent('Files 3 MB · Photos 0 MB · Series 2 MB');
    expect(second).toHaveTextContent('Exports and uploads, removed on their own: 8 MB');
    expect(storage).toHaveTextContent('Disk: 4.1 GB free of 5 GB');
  });

  it('lets the admin choose where alerts go', async () => {
    renderAt('/settings/notifications');
    expect(await screen.findByRole('heading', { name: 'E-mail alerts' })).toBeInTheDocument();
    expect(await screen.findByLabelText('E-mail for alerts')).toBeInTheDocument();
  });

  it('does not warn the admin about their own Garmin key', async () => {
    renderAt('/settings/account');
    expect(await screen.findByRole('heading', { name: 'Garmin' })).toBeInTheDocument();
    expect(await screen.findByText(/Garmin Connect's Personal API key/)).toBeInTheDocument();
    expect(screen.queryByText(/must not be shared/)).not.toBeInTheDocument();
  });

  it('hides the instance settings from anyone else', async () => {
    db.user.is_admin = false;
    const paths = record();
    renderAt('/settings/data');
    expect((await screen.findAllByText('Gear')).length).toBeGreaterThan(0);
    await waitFor(() => expect(paths).toContain('/api/auth/me'));
    expect(screen.queryByRole('heading', { name: 'Backups' })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Storage' })).not.toBeInTheDocument();
    expect(paths).not.toContain('/api/instance');
    expect(paths).not.toContain('/api/instance/storage');
  });
});

describe("a new user's own keys (OS-803)", () => {
  it('starts with an empty Garmin key, says what the terms are, and saves it', async () => {
    db.user.is_admin = false;
    server.use(route('get', '/api/sources', () => json('/api/sources', 'get', NO_GARMIN)));
    const user = userEvent.setup();
    renderAt('/settings/account');
    expect(await screen.findByRole('heading', { name: 'Garmin' })).toBeInTheDocument();
    // The demo comes with a key; the passkeys above have their own Remove, so only in its form.
    const form = within((await screen.findByText(/k3Q9/)).closest('form') as HTMLElement);
    await user.click(form.getByRole('button', { name: 'Remove' }));
    expect(await screen.findByText('Not set')).toBeInTheDocument();
    expect(await screen.findByText(/must not be shared/)).toBeInTheDocument();
    await user.type(await screen.findByLabelText('Paste the key'), 'my-own-garmin-9876');
    await user.click(form.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText(/9876/)).toBeInTheDocument();
  });

  it('offers their own Resend key for the alerts, without the instance address', async () => {
    db.user.is_admin = false;
    const paths = record();
    renderAt('/settings/notifications');
    expect(await screen.findByText(/your account's e-mail/)).toBeInTheDocument();
    expect(await screen.findByLabelText('Paste the key')).toBeInTheDocument();
    expect(paths).not.toContain('/api/instance');
  });

  it('offers their own Anthropic key, and their own model and budget with it (OS-805)', async () => {
    db.user.is_admin = false;
    const paths = record();
    const user = userEvent.setup();
    renderAt('/settings/ai');
    const key = within((await screen.findByLabelText('Paste the key')).closest('form') as HTMLElement);
    if (key.queryByRole('button', { name: 'Remove' }))
      await user.click(key.getByRole('button', { name: 'Remove' }));
    await waitFor(() => expect(screen.queryByLabelText('Monthly budget (USD)')).not.toBeInTheDocument());

    await user.type(await screen.findByLabelText('Paste the key'), 'sk-ant-my-own-5432');
    await user.click(key.getByRole('button', { name: 'Save' }));
    const budget = await screen.findByLabelText('Monthly budget (USD)');
    await user.clear(budget);
    await user.type(budget, '12');
    const form = within(budget.closest('form') as HTMLElement);
    await user.click(form.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(form.getByRole('button', { name: 'Save' })).toBeDisabled());
    expect(budget).toHaveValue(12);
    expect(paths).toContain('/api/ai/settings');
    expect(paths).not.toContain('/api/instance');
  });
});
