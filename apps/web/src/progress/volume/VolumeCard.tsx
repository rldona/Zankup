/**
 * The top of Progress (as the app's and Strava's): the title with a segmented control per sport, then
 * this week (or the week under the pointer) as a hero figure with the sport's other measures and the
 * streak beside it, and the last 12 weeks of the sport's main measure as a line, with the way into the
 * detail page.
 */
import {
  addDays,
  bucketValue,
  isoDay,
  metricsFor,
  monthLabels,
  sportsIn,
  SPORTS,
  volumeQuery,
  weekAt,
  weekTitle,
  type Bucket,
  type VolumeMetric,
} from '@zankup/core';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router';

import { api } from '../../api';
import { locale, t } from '../../i18n';
import { Bone, ChartSkeleton, Pulse } from '../../Skeleton';
import { asSport, useVolumeFormat } from './format';
import { StreakFigure } from './Series';
import { VolumeChart } from './VolumeChart';

export function VolumeCard() {
  const format = useVolumeFormat();
  const [today] = useState(() => isoDay(new Date()));
  const volume = useQuery(volumeQuery(api, { from: weekAt(11, today), to: addDays(today, 1) }, 'week'));
  const [sport, setSport] = useState<string | null>(null);
  const [hovered, setHovered] = useState<number | null>(null);
  const title = (
    <div className="titlebar">
      <h1>{t('nav.progress')}</h1>
      {!volume.isPending && (
        <SportSwitch
          sports={sportsIn((volume.data ?? []) as Bucket[], SPORTS, asSport)}
          sport={sport}
          onChange={(s) => {
            setSport(s);
            setHovered(null);
          }}
        />
      )}
    </div>
  );
  if (volume.isPending)
    return (
      <>
        {title}
        <Pulse>
          <Bone width={120} height={14} />
          <Bone width={220} height={44} style={{ margin: '10px 0 18px' }} />
          <ChartSkeleton height={190} />
        </Pulse>
      </>
    );
  const buckets = (volume.data ?? []) as Bucket[];
  const metrics = metricsFor(sport);
  const chartMetric = metrics[0] ?? 'time';
  const valueOf = (b: Bucket, m: VolumeMetric) => bucketValue(b, m, sport, asSport);
  const last = buckets.length - 1;
  const index = hovered ?? last;
  const week = buckets[index];
  const values = buckets.map((b) => valueOf(b, chartMetric));
  const ticks = format.ticks(Math.max(...values, 0), chartMetric, 2);

  return (
    <>
      {title}
      <section className="pweek" aria-labelledby="p-week">
        <div className="plead">
          <div>
            <div className="hhead">
              <h2 id="p-week">
                {index === last ? t('progress.thisWeek') : week ? weekTitle(week.start, locale) : ''}
              </h2>
            </div>
            <b className="hero num">{format.value(chartMetric, week ? valueOf(week, chartMetric) : 0)}</b>
          </div>
          <dl className="pfigs">
            {metrics.slice(1).map((m) => (
              <div key={m}>
                <dt>{t(`progress.metricShort.${m}`)}</dt>
                <dd className="num">{format.value(m, week ? valueOf(week, m) : 0)}</dd>
              </div>
            ))}
            <StreakFigure />
          </dl>
        </div>
        <VolumeChart
          values={values}
          ticks={ticks}
          tickLabel={(v) => format.tick(chartMetric, v)}
          labels={monthLabels(
            buckets.map((b) => b.start),
            locale,
          )}
          onHover={setHovered}
          height={190}
          summary={`${t('progress.last12Weeks')}: ${values.map((v) => format.value(chartMetric, v)).join(', ')}`}
        />
        <div className="paxis">
          <span>{t('progress.last12Weeks')}</span>
          <Link to={sport ? `/progress/volume?sport=${sport}` : '/progress/volume'}>
            {t('progress.moreDetail')}
          </Link>
        </div>
      </section>
    </>
  );
}

/** A segment per sport done in the last 12 weeks, and all of them first. */
function SportSwitch({
  sports,
  sport,
  onChange,
}: {
  sports: string[];
  sport: string | null;
  onChange: (sport: string | null) => void;
}) {
  return (
    <div className="seg" role="group" aria-label={t('progress.chooseSport')}>
      {[null, ...sports].map((s) => (
        <button key={s ?? 'all'} type="button" aria-pressed={s === sport} onClick={() => onChange(s)}>
          {s ? t(`sport.${asSport(s)}`) : t('progress.all')}
        </button>
      ))}
    </div>
  );
}
