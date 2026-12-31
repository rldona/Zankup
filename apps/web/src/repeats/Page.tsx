import { formatDuration, routeThumbnail } from '@zankup/core';
import { useState, type ReactNode } from 'react';
import { Link, NavLink } from 'react-router';

import '../form/form.css';
import '../home/home.css';
import { t } from '../i18n';
import { MaterialIcon } from '../MaterialIcon';
import { CardSkeleton, Pulse } from '../Skeleton';
import { day } from '../stats/format';
import { Chart } from './Chart';
import { bestOf, type Item, type Time, yearsOf } from './data';
import './repeats.css';
import { Times } from './Times';

/** The items the picker shows before opening it whole. */
const SHOWN = 4;

/**
 * The frame of Your routes and Your segments: one picked among them, its outline and every time it was
 * done on the deep band; under it, the times in a table and the mean of each year.
 */
export function Page({
  base,
  empty,
  items,
  current,
  about,
  times,
  failed,
  heading,
  children,
}: {
  base: '/routes' | '/segments';
  /** What to say and do when there is none. */
  empty: ReactNode;
  items: Item[];
  current: Item | undefined;
  /** Its distance and climb, in words. */
  about?: string;
  /** Oldest first; undefined while they load. */
  times: Time[] | undefined;
  failed: boolean;
  heading: string;
  children: ReactNode;
}) {
  return (
    <div className="todaypage repeatspage">
      <section className="hero">
        <div className="wrap">
          <nav className="repeatsnav" aria-label={t('repeats.nav')}>
            <NavLink to="/routes">{t('repeats.routes')}</NavLink>
            <NavLink to="/segments">{t('repeats.segments')}</NavLink>
          </nav>
          {current ? (
            <>
              <Picker base={base} items={items} current={current} />
              <div className="repeatsgrid">
                <div className="herotext">
                  <h1>{titleOf(current, times)}</h1>
                  <p className="lead">
                    {[about, t('routes.times', { count: current.count })].filter(Boolean).join(', ')}
                    {times?.length ? `. ${lastOf(times)}` : null}
                  </p>
                  <Outline item={current} />
                </div>
                {failed ? (
                  <p role="alert">{t('common.error')}</p>
                ) : times ? (
                  times.length > 0 && <Chart key={current.id} times={times} />
                ) : (
                  <Pulse>
                    <CardSkeleton lines={6} />
                  </Pulse>
                )}
              </div>
            </>
          ) : (
            <div className="herotext">
              <h1>{t(base === '/routes' ? 'routes.title' : 'segments.title')}</h1>
              {empty}
            </div>
          )}
        </div>
      </section>
      {current && (
        <div className="wrap todaybody repeatsbody">
          {times && times.length > 0 && <Times key={current.id} times={times} heading={heading} />}
          <section className="col repeatsyears">
            {times && times.length > 0 && <Years times={times} />}
            {children}
          </section>
        </div>
      )}
    </div>
  );
}

function titleOf(item: Item, times: Time[] | undefined) {
  if (!times?.length) return item.name;
  const best = bestOf(times);
  if (times.length > 1 && times.at(-1)?.seconds === best) return t('repeats.lastBest', { name: item.name });
  return t('repeats.yourBest', { name: item.name, time: formatDuration(best) });
}

function lastOf(times: Time[]) {
  const last = times.at(-1);
  if (!last) return '';
  const values = { date: day(last.day), time: formatDuration(last.seconds) };
  return t(last.seconds === bestOf(times) ? 'repeats.record' : 'repeats.last', values);
}

function Picker({ base, items, current }: { base: string; items: Item[]; current: Item }) {
  const [all, setAll] = useState(false);
  const first = items.slice(0, SHOWN);
  // The one open is always among them.
  const few = first.includes(current) ? first : [...first.slice(0, SHOWN - 1), current];
  return (
    <div className="repeatspick">
      <ul>
        {(all ? items : few).map((item) => {
          const shape = routeThumbnail(item.track, 64, 44, 4, item.precision);
          return (
            <li key={item.id}>
              <Link to={`${base}/${item.id}`} replace aria-current={item === current || undefined}>
                <svg viewBox="0 0 64 44" aria-hidden="true">
                  {shape && <polyline points={shape} />}
                </svg>
                <span>
                  <b>{item.name}</b>
                  <small>
                    {[item.distance, t('routes.times', { count: item.count })].filter(Boolean).join(', ')}
                  </small>
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
      {items.length > SHOWN && (
        <button type="button" aria-expanded={all} onClick={() => setAll(!all)}>
          {all ? t('repeats.fewer') : t('repeats.more', { count: items.length - SHOWN })}
          <MaterialIcon name={all ? 'keyboard_arrow_up' : 'keyboard_arrow_down'} />
        </button>
      )}
    </div>
  );
}

function Outline({ item }: { item: Item }) {
  const shape = routeThumbnail(item.track, 1000, 560, 20, item.precision);
  if (!shape) return null;
  return (
    <svg className="repeatsshape" viewBox="0 0 1000 560" role="img" aria-label={t('repeats.outline')}>
      <polyline points={shape} />
    </svg>
  );
}

function Years({ times }: { times: Time[] }) {
  const years = yearsOf(times);
  const most = Math.max(...years.map((y) => y.mean));
  const [first, last] = [years[0], years.at(-1)];
  const less = first && last ? Math.round(first.mean - last.mean) : 0;
  return (
    <>
      <h2>{t('repeats.years')}</h2>
      <ul className="yearbars">
        {years.map((y) => (
          <li key={y.year}>
            <b>{y.year}</b>
            <span>
              {formatDuration(Math.round(y.mean))}{' '}
              <span className="soft">{t('repeats.in', { count: y.count })}</span>
            </span>
            <i aria-hidden="true">
              <i style={{ width: `${(y.mean / most) * 100}%` }} />
            </i>
          </li>
        ))}
      </ul>
      <p className="soft">
        {!first || years.length < 2
          ? t('repeats.oneYear')
          : less === 0
            ? t('repeats.same', { year: first.year })
            : t(less > 0 ? 'repeats.faster' : 'repeats.slower', {
                time: formatDuration(Math.abs(less)),
                year: first.year,
              })}
      </p>
    </>
  );
}
