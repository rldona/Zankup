import { QueryClient } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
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
const step = (name: string) => screen.findByRole('heading', { level: 1, name });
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
    await step('Tell us who trains');
    expect(router.state.location.pathname).toBe('/welcome');

    await userEvent.click(button('Continue'));
    expect(screen.getByRole('alert')).toHaveTextContent(
      'We still need your date of birth, your weight, your max HR, and at least one sport.',
    );
    expect(screen.getByLabelText('Date of birth')).toHaveFocus();
    await userEvent.type(screen.getByLabelText('Weight (kg)'), '7');
    await userEvent.click(button('Continue'));
    expect(screen.getByRole('alert')).toHaveTextContent(/^Check your date of birth, your weight/);
    await userEvent.clear(screen.getByLabelText('Weight (kg)'));

    await userEvent.type(screen.getByLabelText('Date of birth'), '1986-01-15');
    await userEvent.type(screen.getByLabelText('Weight (kg)'), '70.5');
    await userEvent.click(button(/^I don't know it/));
    expect(Number((screen.getByLabelText(/^Max HR/) as HTMLInputElement).value)).toBeGreaterThan(150);
    await userEvent.click(button('Run'));
    await userEvent.click(button('Swim'));
    await userEvent.click(button('Continue'));

    await step('Where are your activities?');
    expect(db.user).toMatchObject({ birth_date: '1986-01-15', weight_kg: 70.5, sports: ['run', 'swim'] });
    expect(screen.getByText(/Zankup will be empty until/)).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: /^Garmin, automatic/ })).toBeChecked();
    expect(screen.getByRole('link', { name: /Personal API page/ })).toHaveAttribute(
      'href',
      'https://connect.garmin.com/app/settings/personalApiToken',
    );
    await userEvent.type(screen.getByLabelText('Garmin key'), 'a-garmin-key-1234');
    await userEvent.click(button('Connect Garmin'));
    expect(await screen.findByRole('button', { name: 'My whole history' })).toBeInTheDocument();
    expect(screen.queryByLabelText('Garmin key')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('radio', { name: /^All your Strava/ }));
    expect(button('Choose files')).toBeInTheDocument();
    await userEvent.click(button('Continue'));

    await step('The rest can wait');
    expect(db.user.welcomed).toBe(false);
    await userEvent.click(button('Enter Zankup'));
    await waitFor(() => expect(router.state.location.pathname).toBe('/'));
    expect(db.user.welcomed).toBe(true);
  });

  it('opens at the first step with something left, and activities can wait', async () => {
    await about();
    open();
    await step('Where are your activities?');
    await userEvent.click(button('Do it later'));
    await step('The rest can wait');
    await userEvent.click(button('Back'));
    await step('Where are your activities?');
  });

  it('says how connecting Google Health went', async () => {
    await about();
    const router = open('/settings?health=cancelled#health');
    await step('The rest can wait');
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
