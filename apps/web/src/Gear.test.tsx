import { QueryClient } from '@tanstack/react-query';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';

import { App } from './App';
import { gearItem } from './mocks/activityFixtures';
import { server } from './mocks/node';
import { fail, json, route } from './mocks/route';
import { routes } from './router';

const gear = (id: number, name: string, extra: Partial<Parameters<typeof gearItem>[0]> = {}) =>
  gearItem({ id, name, distance_m: 100000, activities: 10, ...extra });

describe('gear: the habitual one (OS-910)', () => {
  it('lists it first with its badge and the retired apart, and the form marks another as habitual', async () => {
    HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) {
      this.setAttribute('open', '');
    };
    const patches: unknown[] = [];
    const list = [
      gear(1, 'Old pair', { retired: true }),
      gear(2, 'Daily trainers'),
      gear(3, 'Race shoes', { habitual: true }),
    ];
    server.use(
      route('get', '/api/gear', () => json('/api/gear', 'get', list)),
      route('patch', '/api/gear/{gear_id}', async ({ params, request }) => {
        const body = await request.json();
        patches.push(body);
        const item = list.find((g) => String(g.id) === params.gear_id);
        if (!item) return fail(404, 'Gear not found');
        return json('/api/gear/{gear_id}', 'patch', { ...item, habitual: body.habitual ?? item.habitual });
      }),
    );
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <App queryClient={queryClient} router={createMemoryRouter(routes, { initialEntries: ['/gear'] })} />,
    );
    const names = await screen.findAllByRole('heading', { level: 3 });
    expect(names.map((h) => h.textContent)).toEqual(['Race shoesHabitual', 'Daily trainers', 'Old pair']);
    const retired = screen.getByRole('heading', { level: 2, name: 'Retired' }).closest('section');
    expect(within(retired as HTMLElement).getAllByRole('heading', { level: 3 })).toEqual([names[2]]);

    const daily = names[1]?.closest('li');
    if (!daily) throw new Error('no card');
    await userEvent.click(within(daily).getByRole('button', { name: 'Edit Daily trainers' }));
    await userEvent.click(screen.getByRole('checkbox', { name: /Habitual/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(patches).toEqual([expect.objectContaining({ habitual: true })]));
  });

  it('says at the top what is past its limit, else what is about to be, but nothing of the retired', async () => {
    const open = (list: ReturnType<typeof gear>[]) => {
      server.use(route('get', '/api/gear', () => json('/api/gear', 'get', list)));
      const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
      render(
        <App queryClient={queryClient} router={createMemoryRouter(routes, { initialEntries: ['/gear'] })} />,
      );
    };
    const limit = { limit_m: 500_000, over_limit: false };
    const past = { limit_m: 500_000, distance_m: 600_000, over_limit: true };
    const worn = gear(1, 'Worn', past);
    const nearly = gear(2, 'Nearly', { ...limit, distance_m: 480_000 });
    const fresh = gear(3, 'Fresh', { ...limit, distance_m: 50_000 });
    const old = gear(4, 'Old', { ...past, retired: true });

    open([worn, nearly, fresh]);
    expect(await screen.findByText('Worn is past its limit.')).toBeInTheDocument();
    cleanup();
    open([worn, gear(5, 'Torn', past)]);
    expect(await screen.findByText('2 items are past their limit.')).toBeInTheDocument();
    cleanup();
    open([nearly, fresh, old]);
    expect(await screen.findByText('Nearly has 20 km left to its limit.')).toBeInTheDocument();
    cleanup();
    open([fresh, old]);
    expect(await screen.findByText('Everything in use is within its limit.')).toBeInTheDocument();
    expect(screen.queryByText(/Past its limit/)).not.toBeInTheDocument();
  });
});
