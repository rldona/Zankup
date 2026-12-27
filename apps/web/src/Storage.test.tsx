import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';

import { server } from './mocks/node';
import { json, route } from './mocks/route';
import { Storage } from './settings/Storage';

const MB = 1024 * 1024;

it.each([
  [{ disk_free: 100 * MB, disk_total: 200 * MB, to_move: null }, /^Whole database.*Disk: .* free of/],
  [{ disk_free: null, disk_total: null, to_move: 3 }, /3 files still only on the server's disk/],
  [{ disk_free: null, disk_total: null, to_move: 0 }, /nothing is only on the server's disk/],
])('says where the files are (OS-813): %o', async (where, text) => {
  server.use(
    route('get', '/api/instance/storage', () =>
      json('/api/instance/storage', 'get', { people: [], database: MB, ...where }),
    ),
  );
  render(
    <QueryClientProvider client={new QueryClient()}>
      <Storage />
    </QueryClientProvider>,
  );
  expect(await screen.findByText(text)).toBeInTheDocument();
});
