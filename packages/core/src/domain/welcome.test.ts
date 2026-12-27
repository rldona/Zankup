import { describe, expect, it } from 'vitest';

import type { Welcome } from '../api/queries';
import { ageOn, estimatedMaxHr, firstSteps, welcomeStep } from './welcome';

const today = new Date(2026, 11, 26);
const state: Welcome = {
  done: false,
  missing: [],
  activities: false,
  importing: false,
  garmin: false,
  health: false,
  goal: false,
};

describe('the Welcome (OS-808)', () => {
  it('counts whole years', () => {
    expect(ageOn('1986-12-26', today)).toBe(40);
    expect(ageOn('1986-12-27', today)).toBe(39);
  });

  it('estimates a max heart rate from the age, only when it is believable', () => {
    expect(estimatedMaxHr('1986-12-26', today)).toBe(180);
    expect(estimatedMaxHr('', today)).toBeNull();
    expect(estimatedMaxHr('2025-01-01', today)).toBeNull();
    expect(estimatedMaxHr('0198-01-01', today)).toBeNull();
  });

  it('opens at the first step with something left', () => {
    expect(welcomeStep({ ...state, missing: ['hr_max'], garmin: true })).toBe(1);
    expect(welcomeStep(state)).toBe(2);
    expect(welcomeStep({ ...state, garmin: true })).toBe(3);
    expect(welcomeStep({ ...state, importing: true })).toBe(3);
    expect(welcomeStep({ ...state, activities: true })).toBe(3);
  });
});

describe('the first steps (OS-810)', () => {
  const done = (s: Partial<Welcome>) => firstSteps({ ...state, ...s })?.map((step) => step.done);

  it('go once the details and an activity are here, whatever is optional', () => {
    expect(done({})).toEqual([true, false, false, false]);
    expect(done({ health: true, goal: true })).toEqual([true, false, true, true]);
    expect(firstSteps({ ...state, activities: true })).toBeNull();
    expect(done({ activities: true, missing: ['hr_max'] })).toEqual([false, true, false, false]);
  });

  it('do not ask an older account for its name or sports', () => {
    expect(firstSteps({ ...state, activities: true, missing: ['display_name', 'sports'] })).toBeNull();
  });

  it('say where each is done and what is on its way', () => {
    expect(firstSteps({ ...state, missing: ['weight_kg', 'hr_max'] })?.[0]?.place).toBe('profile');
    expect(firstSteps({ ...state, missing: ['hr_max'] })?.[0]?.place).toBe('heart');
    expect(firstSteps({ ...state, importing: true })?.map((s) => s.coming)).toEqual([
      false,
      true,
      false,
      false,
    ]);
    expect(firstSteps({ ...state, garmin: true })?.map((s) => s.coming)).toEqual([false, true, true, false]);
  });
});
