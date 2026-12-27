import { expect, it } from 'vitest';

import { SAMPLE_GOAL, sampleAsleep, sampleLanes, sampleNeed } from './samples';

it('covers the whole night with no gaps', () => {
  const lanes = sampleLanes();
  expect(lanes[0]?.from).toBe(0);
  expect(lanes.at(-1)?.to).toBe(1);
  for (let i = 1; i < lanes.length; i++) expect(lanes[i]?.from).toBe(lanes[i - 1]?.to);
  expect(sampleAsleep()).toBe(440);
});

it('knows what turns each section on', () => {
  expect(sampleNeed('week')).toBe('activities');
  expect(sampleNeed('estimates')).toBe('efforts');
  expect(sampleNeed('heart')).toBe('health');
  expect(SAMPLE_GOAL.current_m / SAMPLE_GOAL.target_m).toBeCloseTo(0.5, 1);
});
