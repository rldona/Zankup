import type { Welcome } from '../api/queries';

/** Whole years from a date of birth ("YYYY-MM-DD") to a day. */
export function ageOn(birth: string, today: Date): number {
  const [y = 0, m = 1, d = 1] = birth.split('-').map(Number);
  const before = today.getMonth() + 1 < m || (today.getMonth() + 1 === m && today.getDate() < d);
  return today.getFullYear() - y - (before ? 1 : 0);
}

/**
 * A max heart rate to start with for someone who does not know theirs: 208 − 0.7 × age (Tanaka et al.,
 * 2001). Null without a believable age.
 */
export function estimatedMaxHr(birth: string, today: Date): number | null {
  const age = /^\d{4}-\d{2}-\d{2}$/.test(birth) ? ageOn(birth, today) : 0;
  return age >= 10 && age <= 100 ? Math.round(208 - 0.7 * age) : null;
}

export type WelcomeStep = 1 | 2 | 3;

/** Whether something is already bringing activities in, or some are here. */
export const activitiesReady = (state: Welcome) => state.activities || state.importing || state.garmin;

/** Where the Welcome opens (OS-808): the first step with something required left, else the optional one. */
export function welcomeStep(state: Welcome): WelcomeStep {
  if (state.missing.length) return 1;
  return activitiesReady(state) ? 3 : 2;
}
