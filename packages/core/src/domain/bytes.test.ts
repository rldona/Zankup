import { expect, it } from 'vitest';

import { formatBytes } from './bytes';

it('reads sizes in MB, and in GB from one up', () => {
  expect(formatBytes(0, 'en')).toBe('0 MB');
  expect(formatBytes(1_572_864, 'en')).toBe('1.5 MB');
  expect(formatBytes(1_572_864, 'es')).toBe('1,5 MB');
  expect(formatBytes(5 * 1024 ** 3, 'en')).toBe('5 GB');
});
