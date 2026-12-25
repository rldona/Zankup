import { QueryClient } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter } from 'react-router';
import { expect, it } from 'vitest';

import { App } from './App';
import { db } from './mocks/db';
import { routes } from './router';

it('the privacy policy opens from sign-in, without a session', async () => {
  db.signedIn = false;
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const router = createMemoryRouter(routes, { initialEntries: ['/sign-in'] });
  render(<App queryClient={queryClient} router={router} />);
  await userEvent.click(await screen.findByRole('link', { name: 'Privacy policy' }));
  await waitFor(() => expect(router.state.location.pathname).toBe('/privacy'));
  expect(await screen.findByRole('heading', { level: 1, name: 'Privacy policy' })).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'Google Health' })).toBeInTheDocument();
  expect(screen.getByRole('link', { name: /Limited Use/ })).toHaveAttribute(
    'href',
    'https://developers.google.com/terms/api-services-user-data-policy',
  );
});
