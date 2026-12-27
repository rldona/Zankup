import { describe, expect, it } from 'vitest';

import { ageOn, estimatedMaxHr, welcomeStep } from './welcome';

const today = new Date(2026, 11, 26);
const state = { done: false, missing: [], activities: false, importing: false, garmin: false };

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
