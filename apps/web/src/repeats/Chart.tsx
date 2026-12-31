import { formatDuration } from '@zankup/core';
import { useState } from 'react';
import { Link } from 'react-router';

import { t } from '../i18n';
import { MaterialIcon } from '../MaterialIcon';
import { day } from '../stats/format';
import { bestOf, gapOf, placesOf, type Time } from './data';

/** Every time by its date, the faster the higher, and the one picked with the slider (the last at first). */
export function Chart({ times }: { times: Time[] }) {
  const [picked, setPicked] = useState(times.length - 1);
  const one = times[picked];
  const best = bestOf(times);
  const places = placesOf(times);
  const [first, last] = [times[0], times.at(-1)];
  if (!one || !first || !last) return null;
  return (
    <div className="repeatschart">
      <dl>
        <div>
          <dt>{day(one.day)}</dt>
          <dd>{formatDuration(one.seconds)}</dd>
        </div>
        <div>
          <dt>{t('repeats.gap')}</dt>
          <dd>{gapOf(one.seconds, best)}</dd>
        </div>
        <div>
          <dt>{t('repeats.hr')}</dt>
          <dd>{one.hr ?? '–'}</dd>
        </div>
      </dl>
      {times.length > 1 && (
        <>
          <div className="repeatsdots" aria-hidden="true">
            <svg viewBox="0 0 100 100" preserveAspectRatio="none">
              <polyline points={places.map((p) => `${p.x.toFixed(2)},${p.y.toFixed(2)}`).join(' ')} />
            </svg>
            {places.map((p, i) => (
              <i
                key={i}
                className={i === picked ? 'on' : times[i]?.seconds === best ? 'best' : undefined}
                style={{ left: `${p.x}%`, top: `${p.y}%` }}
              />
            ))}
          </div>
          <input
            type="range"
            min={0}
            max={times.length - 1}
            value={picked}
            onChange={(e) => setPicked(Number(e.target.value))}
            aria-label={t('repeats.pick')}
            aria-valuetext={`${day(one.day)}, ${formatDuration(one.seconds)}`}
          />
          <p className="repeatsends">
            <span>{day(first.day)}</span>
            <span>{t('repeats.higher')}</span>
            <span>{day(last.day)}</span>
          </p>
        </>
      )}
      <p>
        <Link to={`/activities/${one.activity}`} className="repeatsopen">
          {t('repeats.open')}
          <MaterialIcon name="chevron_right" />
        </Link>
      </p>
    </div>
  );
}
