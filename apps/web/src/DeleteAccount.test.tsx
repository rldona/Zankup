import { QueryClient } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it } from 'vitest';

import { App } from './App';
import { db } from './mocks/db';
import { server } from './mocks/node';
import { fail, route } from './mocks/route';
import { routes } from './router';

function renderAccount() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const router = createMemoryRouter(routes, { initialEntries: ['/settings/account'] });
  render(<App router={router} queryClient={queryClient} />);
  return router;
}

const open = async () => userEvent.click(await screen.findByRole('button', { name: 'Delete my account…' }));
const confirm = () => screen.getByRole('button', { name: 'Delete for good' });

describe('deleting your account (OS-812)', () => {
  beforeEach(() => {
    db.user.is_admin = false;
  });

  it('asks for the address and the password, then signs out', async () => {
    const router = renderAccount();
    await open();
    expect(screen.getByRole('link', { name: 'Export your data first' })).toHaveAttribute(
      'href',
      '/settings/data',
    );
    expect(confirm()).toBeDisabled();
    await userEvent.type(screen.getByLabelText(/to confirm$/), db.user.email.toUpperCase());
    await userEvent.type(screen.getByLabelText('Password'), 'not this one');
    await userEvent.click(confirm());
    expect(await screen.findByRole('alert')).toHaveTextContent('That password is not right.');
    expect(db.signedIn).toBe(true);

    server.use(
      route(
        'post',
        '/api/account/delete',
        () => ((db.signedIn = false), new Response(null, { status: 204 })),
      ),
    );
    await userEvent.click(confirm());
    expect(await screen.findByText('Your account and your data have been deleted.')).toBeInTheDocument();
    await waitFor(() => expect(router.state.location.pathname).toBe('/sign-in'));
  });

  it('without a password, asks to sign in again when the session is not recent', async () => {
    db.user.has_password = false;
    server.use(route('post', '/api/account/delete', () => fail(403, 'Sign in again to delete the account')));
    renderAccount();
    await open();
    expect(screen.queryByLabelText('Password')).not.toBeInTheDocument();
    await userEvent.type(screen.getByLabelText(/to confirm$/), db.user.email);
    await userEvent.click(confirm());
    expect(await screen.findByRole('alert')).toHaveTextContent(/sign in again/);
  });

  it('is not offered to the admin', async () => {
    db.user.is_admin = true;
    renderAccount();
    expect(await screen.findByRole('heading', { name: 'Invite someone' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Delete your account' })).not.toBeInTheDocument();
  });
});
