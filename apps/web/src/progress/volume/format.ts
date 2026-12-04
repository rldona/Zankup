/** What Volume, Series and the Training log share on the web: units, dates, sports and their colours. */
import { SPORTS, valueOf, volumeFormat, type CalendarDay, type LogMetric, type Sport } from '@zankup/core';
import { useMemo, type CSSProperties } from 'react';

import { locale } from '../../i18n';
import { usePrefs } from '../../prefs';

export type Activities = CalendarDay['activities'];

export const asSport = (value: string): Sport =>
  (SPORTS as readonly string[]).includes(value) ? (value as Sport) : 'other';

/** Totals, axis labels and ticks in the person's units and language. */
export function useVolumeFormat() {
  const imperial = usePrefs().units === 'imperial';
  return useMemo(() => volumeFormat(imperial, locale), [imperial]);
}

export const sportColour = (sport: string) => `var(--${asSport(sport)})`;

/** A sport's colour for its dot (.sdot); none for a goal or a figure across every sport. */
export const sportDot = (sport: string | null | undefined): CSSProperties | undefined =>
  sport ? ({ '--sport': sportColour(sport) } as CSSProperties) : undefined;

/** A day's colour: its sport's, or a neutral grey when it has more than one activity. */
export const dayColour = (activities: Activities) =>
  activities.length === 1 && activities[0] ? sportColour(activities[0].sport) : 'var(--muted)';

export const total = (activities: Activities, metric: LogMetric) =>
  activities.reduce((sum, a) => sum + valueOf(a, metric), 0);

export const at = (iso: string) => new Date(`${iso}T12:00:00`);

export const longDate = (iso: string) =>
  at(iso).toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric' });

export const shortDate = (iso: string) =>
  at(iso).toLocaleDateString(locale, { day: '2-digit', month: '2-digit', year: '2-digit' });

/** The week's day initials, Monday first. */
export const dayLetters = (days: string[]) =>
  days.map((d) => at(d).toLocaleDateString(locale, { weekday: 'narrow' }).toUpperCase());
