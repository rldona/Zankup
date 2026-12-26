import { QueryClient } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { App } from './App';
import { db } from './mocks/db';
import { newAccount } from './mocks/handlers/account';
import { routes } from './router';

function open(path = '/') {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(<App router={router} queryClient={queryClient} />);
  return router;
}

const button = (name: string | RegExp) => screen.getByRole('button', { name });
const step = (name: string) => screen.findByRole('heading', { level: 2, name });
const about = () =>
  Object.assign(db.user, { birth_date: '1990-05-01', weight_kg: 68, sports: ['run'] }) && setHr();
const setHr = () =>
  fetch('/api/settings', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ hr_max: 186 }),
  });

describe('the Welcome (OS-808)', () => {
  beforeEach(() => {
    newAccount();
    window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;
  });

  it('takes a new account to the app through its three steps', async () => {
    const router = open('/stats');
    await step('You');
    expect(router.state.location.pathname).toBe('/welcome');

    await userEvent.click(button('Continue'));
    expect(screen.getByRole('alert')).toHaveTextContent(/Fill in every field/);

    await userEvent.type(screen.getByLabelText('Date of birth'), '1986-01-15');
    await userEvent.type(screen.getByLabelText('Weight (kg)'), '70.5');
    await userEvent.click(button(/^I don't know it/));
    expect(Number((screen.getByLabelText(/^Max HR/) as HTMLInputElement).value)).toBeGreaterThan(150);
    await userEvent.click(button('Run'));
    await userEvent.click(button('Swim'));
    await userEvent.click(button('Continue'));

    await step('Your activities');
    expect(db.user).toMatchObject({ birth_date: '1986-01-15', weight_kg: 70.5, sports: ['run', 'swim'] });
    expect(screen.getByText(/Zankup will be empty until/)).toBeInTheDocument();
    await userEvent.click(screen.getByText('Garmin, automatically'));
    const garmin = screen.getByText('Garmin, automatically').closest('details') as HTMLElement;
    expect(within(garmin).getByRole('link', { name: /Personal API page/ })).toHaveAttribute(
      'href',
      'https://connect.garmin.com/app/settings/personalApiToken',
    );
    await userEvent.type(within(garmin).getByLabelText('Paste the key'), 'a-garmin-key-1234');
    await userEvent.click(within(garmin).getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Done: your activities are on their way.')).toBeInTheDocument();
    expect(await within(garmin).findByRole('button', { name: 'My whole history' })).toBeInTheDocument();
    await userEvent.click(button('Continue'));

    await step('Optional');
    expect(db.user.welcomed).toBe(false);
    await userEvent.click(button('Enter Zankup'));
    await waitFor(() => expect(router.state.location.pathname).toBe('/'));
    expect(db.user.welcomed).toBe(true);
  });

  it('opens at the first step with something left, and activities can wait', async () => {
    await about();
    open();
    await step('Your activities');
    await userEvent.click(button('Do it later'));
    await step('Optional');
    await userEvent.click(button('Back'));
    await step('Your activities');
  });

  it('says how connecting Google Health went', async () => {
    await about();
    const router = open('/settings?health=cancelled#health');
    await step('Optional');
    expect(router.state.location.pathname).toBe('/welcome');
    expect(await screen.findByText('Google Health was not connected.')).toBeInTheDocument();
  });

  it('leaves the account page open, to sign out or delete the account', async () => {
    const router = open('/settings/account');
    expect(await screen.findByRole('heading', { name: 'Delete your account' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/settings/account');
  });

  it('is over for whoever finished it', async () => {
    db.user.welcomed = true;
    const router = open('/welcome');
    await waitFor(() => expect(router.state.location.pathname).toBe('/'));
  });
});
