import {
  formatHoursMinutes,
  SLEEP_LANES,
  sleepBlocks,
  sleepDurationBand,
  sleepScoreBand,
  stageTotals,
  type HealthDay,
  type HealthNight,
  type MessageKey,
} from '@zankup/core';
import type { ReactNode } from 'react';

import { t } from '../i18n';
import { ZankupMark } from '../Mark';

type Sleep = NonNullable<HealthDay['sleep']>;

/**
 * The score and the hours asleep, side by side, each with the band it falls in as a note and whose
 * figure it is beside its label (OS-1011): Zankup's mark on the score (worked out here), the source's
 * (`sourceMark`) on the hours.
 */
export function SleepTiles({ sleep, sourceMark }: { sleep: Sleep; sourceMark?: ReactNode }) {
  const asleep = sleep.asleep_s ?? 0;
  const band = sleep.score != null ? sleepScoreBand(sleep.score) : null;
  const length = sleepDurationBand(asleep);
  return (
    <div className="hfigs sleepfigs">
      <article>
        <p className="hlabel">
          {t('health.score')}
          <ZankupMark label={t('health.zankupScore')} />
        </p>
        <p className="hvalue num">{sleep.score ?? '–'}</p>
        {band && <p className="hnote">{t(`health.band.${band}`)}</p>}
      </article>
      <article>
        <p className="hlabel">
          {t('health.duration')}
          {sourceMark}
        </p>
        <p className="hvalue num">{formatHoursMinutes(asleep)}</p>
        <p className="hnote">{t(`health.goal.${length}` as MessageKey)}</p>
      </article>
    </div>
  );
}

/**
 * The night's stages, one thin lane each (awake, REM, light, deep) with the time spent in it on its
 * left: every stage in the one hue of deep sleep, lighter the shallower it is. The clock runs underneath.
 */
export function StageLanes({ night, sleep }: { night: HealthNight; sleep: Sleep }) {
  const list = sleepBlocks(night.stages);
  const spent = stageTotals(night.stages);
  const total = list.reduce((end, b) => Math.max(end, b.end), 0) || 1;
  const pct = (s: number) => `${(s / total) * 100}%`;
  const start = new Date(sleep.start_utc).getTime() + (sleep.utc_offset_s ?? 0) * 1000;
  const clock = (s: number) => {
    const d = new Date(start + s * 1000);
    return `${d.getUTCHours()}:${String(d.getUTCMinutes()).padStart(2, '0')}`;
  };
  return (
    <div className="lanes" role="img" aria-label={t('health.stagesLabel')}>
      {SLEEP_LANES.map((lane, i) => (
        <div className="lane" key={lane}>
          <span className="lanename">
            {t(`health.stage.${lane}`)} · <span className="num">{formatHoursMinutes(spent[lane])}</span>
          </span>
          <span className={`lanetrack stage-${lane}`}>
            {list
              .filter((b) => b.lane === i)
              .map((b) => (
                <i key={b.start} style={{ left: pct(b.start), width: `max(2px, ${pct(b.end - b.start)})` }} />
              ))}
          </span>
        </div>
      ))}
      <div className="lane">
        <span />
        <span className="laneclock num">
          {[0, total / 2, total].map((s) => (
            <span key={s}>{clock(s)}</span>
          ))}
        </span>
      </div>
    </div>
  );
}
