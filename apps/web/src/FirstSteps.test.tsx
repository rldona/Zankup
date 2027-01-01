import { QueryClient } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';

import { App } from './App';
import { server } from './mocks/node';
import { json, route, type Res } from './mocks/route';
import { routes } from './router';

type Welcome = Res<'/api/welcome', 'get'>;

/** Opens Home for an account in that state; the answer can change later. */
function open(state: Partial<Welcome>) {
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
  server.use(route('get', '/api/welcome', () => json('/api/welcome', 'get', { ...now })));
  const router = createMemoryRouter(routes, { initialEntries: ['/'] });
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<App router={router} queryClient={queryClient} />);
  return { now, router, queryClient };
}
const card = () => screen.findByRole('region', { name: 'First steps' });

describe('the first steps on Home (OS-810)', () => {
  it('lists what is left, tick themselves off and go with the first activity', async () => {
    const { now, queryClient } = open({});
    const steps = await card();
    expect(within(steps).getByText('1 of 4')).toBeInTheDocument();
    expect(within(steps).queryByRole('link', { name: /Your details/ })).not.toBeInTheDocument();
    expect(within(steps).getByRole('link', { name: /Your first goal/ })).toHaveAttribute('href', '/goals');
    expect(within(steps).getByRole('link', { name: /Your health/ })).toHaveAttribute(
      'href',
      '/settings/health',
    );

    now.goal = true;
    await queryClient.invalidateQueries({ queryKey: ['welcome'] });
    expect(await within(steps).findByText('2 of 4')).toBeInTheDocument();

    now.activities = true;
    await queryClient.invalidateQueries({ queryKey: ['welcome'] });
    await waitFor(() =>
      expect(screen.queryByRole('region', { name: 'First steps' })).not.toBeInTheDocument(),
    );
  });

  it('opens the ways for activities to arrive, and comes back', async () => {
    const { router } = open({});
    await userEvent.click(within(await card()).getByRole('link', { name: /Your first activity/ }));
    expect(await screen.findByRole('heading', { name: 'Where are your activities?' })).toBeInTheDocument();
    expect(screen.getByText('Garmin, automatic')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Continue' })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('link', { name: 'Back to Home' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/'));
  });

  it('says what is on its way', async () => {
    open({ garmin: true });
    const activity = within(await card()).getByRole('link', { name: /Your first activity/ });
    expect(activity).toHaveTextContent('On its way.');
  });
});
