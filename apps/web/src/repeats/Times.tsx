import { formatDuration } from '@zankup/core';
import { useState } from 'react';
import { Link } from 'react-router';

import { t } from '../i18n';
import { MaterialIcon } from '../MaterialIcon';
import { day } from '../stats/format';
import { bestOf, gapOf, type Time } from './data';

const PAGE = 8;

/** All the times, the latest or the fastest first, a few at a time; each date opens its activity. */
export function Times({ times, heading }: { times: Time[]; heading: string }) {
  const [order, setOrder] = useState<'day' | 'time'>('day');
  const [page, setPage] = useState(0);
  const best = bestOf(times);
  const latest = [...times].reverse();
  const sorted = order === 'day' ? latest : latest.sort((a, b) => a.seconds - b.seconds);
  const from = page * PAGE;
  const to = Math.min(times.length, from + PAGE);
  return (
    <section className="col repeatstimes">
      <div className="repeatshead">
        <h2>{heading}</h2>
        <div className="fitranges" role="group" aria-label={t('repeats.order')}>
          {(['day', 'time'] as const).map((o) => (
            <button
              key={o}
              type="button"
              aria-pressed={order === o}
              onClick={() => {
                setOrder(o);
                setPage(0);
              }}
            >
              {t(o === 'day' ? 'repeats.recent' : 'repeats.fastest')}
            </button>
          ))}
        </div>
      </div>
      <table>
        <thead>
          <tr>
            <th scope="col">{t('repeats.date')}</th>
            <th scope="col">{t('repeats.time')}</th>
            <th scope="col">{t('repeats.difference')}</th>
            <th scope="col">{t('repeats.hrShort')}</th>
          </tr>
        </thead>
        <tbody>
          {sorted.slice(from, to).map((x, i) => (
            <tr key={`${x.activity}-${i}`}>
              <th scope="row">
                <Link to={`/activities/${x.activity}`}>{day(x.day)}</Link>
                {x.note && <small>{x.note}</small>}
              </th>
              <td>{formatDuration(x.seconds)}</td>
              <td className={x.seconds === best ? 'best' : 'gap'}>{gapOf(x.seconds, best)}</td>
              <td>{x.hr ?? '–'}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {times.length > PAGE && (
        <div className="repeatspager">
          <button
            type="button"
            className="iconbtn"
            aria-label={t('repeats.previous')}
            disabled={page === 0}
            onClick={() => setPage(page - 1)}
          >
            <MaterialIcon name="chevron_left" />
          </button>
          <span aria-live="polite">{t('repeats.range', { from: from + 1, to, count: times.length })}</span>
          <button
            type="button"
            className="iconbtn"
            aria-label={t('repeats.next')}
            disabled={to === times.length}
            onClick={() => setPage(page + 1)}
          >
            <MaterialIcon name="chevron_right" />
          </button>
        </div>
      )}
    </section>
  );
}
