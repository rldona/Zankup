import { formatDuration, usesPace, type ActivitySummary, type MessageKey, type Sport } from '@zankup/core';

import { t } from '../i18n';
import type { Format } from '../progress/more/data';

export type Figure = { label: MessageKey; value: string };

/** A row's figures: the distance (when there is one), the time, and the pace, speed or heart rate. */
export function rowFigures(a: ActivitySummary, sport: Sport, format: Format) {
  const seconds = a.moving_s ?? a.duration_s;
  const time: Figure = { label: 'feed.stat.time', value: formatDuration(seconds) };
  const hr: Figure | null = a.avg_hr
    ? { label: 'feed.stat.hr', value: t('today.bpm', { value: a.avg_hr }) }
    : null;
  if (!a.distance_m) return { distance: null, time, rate: hr, hr: null };
  const speed = seconds > 0 ? a.distance_m / seconds : 0;
  const rate: Figure = usesPace(sport)
    ? { label: 'feed.stat.pace', value: format.pace(speed) }
    : { label: 'feed.stat.speed', value: format.speed(speed) };
  return {
    distance: { label: 'feed.stat.distance', value: format.distance(a.distance_m) } as Figure,
    time,
    rate,
    hr,
  };
}
