/**
 * Last night at the top of Health: how it went in one sentence and its stages, a row each with the time
 * spent in it. An older night, when it is the latest there is, says its day instead of judging it.
 */
import {
  formatHoursMinutes,
  healthNightQuery,
  SLEEP_LANES,
  sleepBlocks,
  sleepDurationBand,
  sleepScoreBand,
  stageTotals,
  type HealthDay,
} from '@zankup/core';
import { useQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';

import { api } from '../api';
import { t } from '../i18n';
import { longDay, sourcesOf } from './names';

type Sleep = NonNullable<HealthDay['sleep']>;

export function SleepBand({
  day,
  today,
  loading,
  actions,
}: {
  /** The latest day with a night, if any. */
  day: HealthDay | undefined;
  today: string;
  loading: boolean;
  actions: ReactNode;
}) {
  const sleep = day?.sleep;
  const time = formatHoursMinutes(sleep?.asleep_s ?? 0);
  return (
    <section className="hero nighthero" aria-busy={loading}>
      <div className="wrap">
        <div className="herotop">
          <div className="herotext">
            <h1>
              {!sleep
                ? t('nav.health')
                : day.day !== today
                  ? t('health.nightOn', { day: longDay(day.day), time })
                  : sleep.score == null
                    ? t('health.sleptFor', { time })
                    : t(`health.slept.${sleepScoreBand(sleep.score)}`, { time })}
            </h1>
            {sleep && (
              <p className="lead">
                {sleep.score != null && `${t('health.scoreOf', { score: sleep.score })} `}
                {sleep.asleep_s != null && t(`health.sleepGoal.${sleepDurationBand(sleep.asleep_s)}`)}
              </p>
            )}
            {!sleep && !loading && <p className="lead">{t('health.noNight')}</p>}
          </div>
          <div className="nightactions">{actions}</div>
        </div>
        {loading ? (
          <div className="nightwait">
            <span className="vh" role="status">
              {t('common.loading')}
            </span>
          </div>
        ) : (
          sleep && <Stages day={day.day} sleep={sleep} />
        )}
      </div>
    </section>
  );
}

function Stages({ day, sleep }: { day: string; sleep: Sleep }) {
  const night = useQuery(healthNightQuery(api, day));
  const stages = night.data?.stages ?? [];
  const blocks = sleepBlocks(stages);
  const spent = stageTotals(stages);
  const total = blocks.reduce((end, b) => Math.max(end, b.end), 0);
  const start = new Date(sleep.start_utc).getTime();
  const clock = (ms: number) => {
    const at = new Date(ms + (sleep.utc_offset_s ?? 0) * 1000);
    return `${at.getUTCHours()}:${String(at.getUTCMinutes()).padStart(2, '0')}`;
  };
  const hours = [clock(start), clock(new Date(sleep.end_utc).getTime())] as const;
  return (
    <>
      {night.isPending ? (
        <div className="nightwait" aria-busy="true" />
      ) : total > 0 ? (
        <div className="nightstages">
          <dl>
            {SLEEP_LANES.map((lane) => (
              <div key={lane}>
                <dt className={lane}>{t(`health.stage.${lane}`)}</dt>
                <dd>{formatHoursMinutes(spent[lane])}</dd>
              </div>
            ))}
          </dl>
          <div>
            <div className="hypnogram" role="img" aria-label={t('health.stagesLabel')}>
              {blocks.map((b) => (
                <i
                  key={b.start}
                  className={SLEEP_LANES[b.lane]}
                  style={{
                    left: `${(b.start / total) * 100}%`,
                    width: `${((b.end - b.start) / total) * 100}%`,
                    top: `${b.lane * 25}%`,
                  }}
                />
              ))}
            </div>
            <p className="nightclock">
              {[0, total / 2, total].map((s) => (
                <span key={s}>{clock(start + s * 1000)}</span>
              ))}
            </p>
          </div>
        </div>
      ) : (
        <p className="nighthours">{t('health.nightHours', { from: hours[0], to: hours[1] })}</p>
      )}
      <p className="nightfrom">
        {sourcesOf(sleep)}
        {sleep.score != null && ` · ${t('health.zankupScore')}`}
      </p>
    </>
  );
}
