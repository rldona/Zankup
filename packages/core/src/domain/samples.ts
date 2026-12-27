/**
 * The sample data a section shows until it has its own (OS-809): made up, the same on the web and the
 * Android app (core/ui's Samples.kt), and only for drawing still pictures. None of it comes from the API.
 */
import type { Sport } from './sports';

export type SampleSection =
  'week' | 'activities' | 'volume' | 'fitness' | 'estimates' | 'sleep' | 'heart' | 'goal';

/** What turns a section on: its dialog's steps and where they lead. */
export type SampleNeed = 'activities' | 'efforts' | 'health' | 'goal';

const NEEDS: Record<SampleSection, SampleNeed> = {
  week: 'activities',
  activities: 'activities',
  volume: 'activities',
  fitness: 'activities',
  estimates: 'efforts',
  sleep: 'health',
  heart: 'health',
  goal: 'goal',
};

export const sampleNeed = (section: SampleSection): SampleNeed => NEEDS[section];

/** Minutes trained from Monday to Sunday: a run, a ride and a longer run. */
export const SAMPLE_WEEK: readonly { minutes: number; sport: Sport }[] = [
  { minutes: 0, sport: 'run' },
  { minutes: 45, sport: 'run' },
  { minutes: 0, sport: 'run' },
  { minutes: 95, sport: 'ride' },
  { minutes: 0, sport: 'run' },
  { minutes: 0, sport: 'run' },
  { minutes: 70, sport: 'run' },
];

export const SAMPLE_ACTIVITIES: readonly { sport: Sport; distance_m: number; moving_s: number }[] = [
  { sport: 'run', distance_m: 12_400, moving_s: 4200 },
  { sport: 'ride', distance_m: 41_800, moving_s: 5700 },
  { sport: 'run', distance_m: 8_200, moving_s: 2700 },
];

/** Kilometres run in each of the last twelve weeks. */
export const SAMPLE_VOLUME: readonly number[] = [14, 18, 21, 12, 22, 25, 28, 16, 27, 31, 33, 21];

export const SAMPLE_FITNESS: readonly number[] = [22, 24, 25, 28, 30, 29, 33, 36, 38, 37, 41, 44];
export const SAMPLE_FATIGUE: readonly number[] = [28, 34, 25, 40, 44, 27, 46, 52, 41, 33, 55, 48];

export const SAMPLE_VO2 = 47;
export const SAMPLE_FTP = 218;

export type SampleStage = 'awake' | 'rem' | 'light' | 'deep';

/** The night's stages in order, in minutes: 7 h 20 min asleep. */
export const SAMPLE_NIGHT: readonly { stage: SampleStage; minutes: number }[] = [
  { stage: 'light', minutes: 25 },
  { stage: 'deep', minutes: 50 },
  { stage: 'light', minutes: 40 },
  { stage: 'rem', minutes: 20 },
  { stage: 'light', minutes: 45 },
  { stage: 'deep', minutes: 35 },
  { stage: 'awake', minutes: 10 },
  { stage: 'light', minutes: 60 },
  { stage: 'rem', minutes: 35 },
  { stage: 'light', minutes: 50 },
  { stage: 'awake', minutes: 5 },
  { stage: 'light', minutes: 35 },
  { stage: 'rem', minutes: 45 },
];

export const SAMPLE_HRV: readonly number[] = [52, 55, 49, 58, 61, 57, 54, 63, 60, 66, 62, 59, 64, 68];
export const SAMPLE_READINESS: readonly number[] = [61, 66, 55, 70, 74, 69, 63, 78, 72, 81, 75, 70, 77, 84];

/** A month's distance goal, halfway. */
export const SAMPLE_GOAL = { target_m: 100_000, current_m: 52_000 } as const;

/** Where each stage of the night starts and ends, from 0 to 1. */
export function sampleLanes(): { stage: SampleStage; from: number; to: number }[] {
  const total = SAMPLE_NIGHT.reduce((sum, s) => sum + s.minutes, 0);
  let at = 0;
  return SAMPLE_NIGHT.map(({ stage, minutes }) => {
    const from = at / total;
    at += minutes;
    return { stage, from, to: at / total };
  });
}

/** Minutes asleep in the sample night. */
export const sampleAsleep = () =>
  SAMPLE_NIGHT.reduce((sum, s) => sum + (s.stage === 'awake' ? 0 : s.minutes), 0);
