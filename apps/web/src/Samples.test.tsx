import { QueryClient } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it } from 'vitest';

import { App } from './App';
import { db } from './mocks/db';
import { server } from './mocks/node';
import { json, route, type Res } from './mocks/route';
import { routes } from './router';

type Welcome = Res<'/api/welcome', 'get'>;

const NOTHING: Welcome = {
  done: true,
  missing: [],
  activities: false,
  importing: false,
  garmin: false,
  health: false,
  goal: false,
};

/** A page for an account in that state, which can change later; `asked` is every path requested. */
function open(path: string, state: Partial<Welcome> = {}) {
  const now = { ...NOTHING, ...state };
  const asked: string[] = [];
  server.events.on('request:start', ({ request }) => void asked.push(new URL(request.url).pathname));
  server.use(route('get', '/api/welcome', () => json('/api/welcome', 'get', { ...now })));
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<App router={router} queryClient={queryClient} />);
  return { now, asked, router, queryClient };
}

const sample = (name: string) => screen.findByRole('region', { name });
const titles = async () => {
  await screen.findAllByText('Example');
  return screen
    .getAllByRole('button', { name: 'Enable now' })
    .map((b) => b.closest('section')?.querySelector('h2')?.textContent);
};

beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) {
    this.open = true;
  };
});

describe('sample data until there is some (OS-809)', () => {
  it('fills Home, still and out of reach, and asks for nothing', async () => {
    const { asked } = open('/');
    expect(await titles()).toEqual([
      'Your week will show here',
      'Your activities will show here',
      "Here you'll see your VO₂ max and FTP",
      "Here you'll see your sleep",
    ]);
    for (const picture of document.querySelectorAll('.samplepic')) {
      expect(picture).toHaveAttribute('aria-hidden', 'true');
      expect(picture).toHaveAttribute('inert');
      expect(picture.querySelector('a, button, [tabindex]')).toBeNull();
    }
    asked.length = 0;
    await new Promise((done) => setTimeout(done, 100));
    expect(asked).toEqual([]);
  });

  it('opens the steps of a section, and where they are done', async () => {
    const { router } = open('/');
    await userEvent.click(
      within(await sample('Your week will show here')).getByRole('button', { name: 'Enable now' }),
    );
    const steps = await screen.findByRole('dialog', { name: 'Bring your activities' });
    expect(within(steps).getAllByRole('listitem')).toHaveLength(3);
    expect(steps).not.toHaveTextContent('on its way');
    await userEvent.click(within(steps).getByRole('link', { name: 'See how' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/welcome'));
  });

  it('says when something is on its way', async () => {
    open('/', { garmin: true });
    await userEvent.click(
      within(await sample('Your week will show here')).getByRole('button', { name: 'Enable now' }),
    );
    expect(await screen.findByRole('dialog')).toHaveTextContent('already on its way');
  });

  it('leaves Home as soon as an activity arrives', async () => {
    const { now, queryClient } = open('/');
    await sample('Your week will show here');
    now.activities = true;
    await queryClient.invalidateQueries({ queryKey: ['welcome'] });
    expect(await screen.findByRole('heading', { name: 'This week' })).toBeInTheDocument();
    expect(screen.queryByText('Example')).not.toBeInTheDocument();
  });

  it('keeps on Progress only what is not turned on yet', async () => {
    open('/progress', { goal: true });
    expect(await titles()).toEqual([
      "Here you'll see how much you train",
      "Here you'll see your fitness and fatigue",
      "Here you'll see your VO₂ max and FTP",
    ]);
  });

  it('fills Stats too', async () => {
    open('/stats');
    expect(await titles()).toHaveLength(3);
  });

  it('shows none with everything on', async () => {
    open('/progress', { activities: true, health: true, goal: true });
    expect(await screen.findByRole('heading', { name: 'More about your training' })).toBeInTheDocument();
    expect(screen.queryByText('Example')).not.toBeInTheDocument();
  });

  it('shows the activities sample in an empty list', async () => {
    db.activities.length = 0;
    open('/activities');
    expect(await titles()).toEqual(['Your activities will show here']);
  });

  it('shows sleep and heart samples in Health without any data', async () => {
    server.use(route('get', '/api/wellness/days', () => json('/api/wellness/days', 'get', [])));
    open('/health', { activities: true });
    expect(await titles()).toEqual(["Here you'll see your sleep", "Here you'll see your HRV and readiness"]);
  });

  it('only says so when just this period of Health is empty', async () => {
    server.use(route('get', '/api/wellness/days', () => json('/api/wellness/days', 'get', [])));
    open('/health', { activities: true, health: true });
    expect(await screen.findByText(/No health data yet/)).toBeInTheDocument();
    expect(screen.queryByText('Example')).not.toBeInTheDocument();
  });

  it('opens the goal form from the sample goal', async () => {
    server.use(route('get', '/api/goals', () => json('/api/goals', 'get', [])));
    const { router } = open('/goals');
    await userEvent.click(
      within(await sample("Here you'll see how your goals are going")).getByRole('button'),
    );
    await userEvent.click(await screen.findByRole('link', { name: 'Add goal' }));
    expect(await screen.findByRole('dialog', { name: 'Add goal' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(router.state.location.search).toBe('');
  });
});
