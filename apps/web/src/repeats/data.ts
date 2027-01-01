import { formatDuration } from '@zankup/core';

import { t } from '../i18n';

/** Something done more than once, a route or a segment, as the picker shows it. */
export type Item = {
  id: number;
  name: string;
  /** Encoded polyline and its precision. */
  track: string | null;
  precision: 5 | 6;
  distance: string | null;
  count: number;
};

/** One of the times it was done. */
export type Time = {
  activity: number;
  day: string;
  seconds: number;
  hr: number | null;
  /** The pace or the power, when known. */
  note: string | null;
};

export const bestOf = (times: Time[]) => Math.min(...times.map((x) => x.seconds));

/** "Best", or how far from it: "+4:01". */
export const gapOf = (seconds: number, best: number) =>
  seconds <= best ? t('repeats.best') : `+${formatDuration(seconds - best)}`;

export type Year = { year: string; mean: number; count: number };

/** The mean time of each year, oldest first. */
export function yearsOf(times: Time[]): Year[] {
  const by = new Map<string, number[]>();
  for (const x of times) {
    const year = x.day.slice(0, 4);
    by.set(year, [...(by.get(year) ?? []), x.seconds]);
  }
  return [...by]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([year, all]) => ({ year, mean: all.reduce((s, v) => s + v, 0) / all.length, count: all.length }));
}

/** Where each time goes in the chart, in %: by its date across, the faster the higher. */
export function placesOf(times: Time[]): { x: number; y: number }[] {
  const at = times.map((x) => Date.parse(x.day));
  const from = Math.min(...at);
  const span = Math.max(...at) - from;
  const best = bestOf(times);
  const range = Math.max(...times.map((x) => x.seconds)) - best;
  return times.map((x, i) => ({
    x: span ? (((at[i] ?? from) - from) / span) * 100 : 50,
    y: range ? 6 + ((x.seconds - best) / range) * 88 : 50,
  }));
}
