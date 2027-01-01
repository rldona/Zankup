/** You's figures: the time by sport, this year or ever, and the best time at each running distance. */
import {
  effortShown,
  formatDuration,
  formatHoursMinutes,
  formatters,
  type MessageKey,
  type ProfileSummary,
} from '@zankup/core';
import { useMemo, useState, type ReactNode } from 'react';
import { Link } from 'react-router';

import { locale, t } from '../i18n';
import { usePrefs } from '../prefs';
import { asSport } from '../progress/more/data';
import { SportIcon } from '../SportIcon';
import { useWhole } from './whole';

const day = (iso: string) =>
  new Date(iso).toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric' });

/**
 * A table that scrolls sideways on a narrow screen instead of wrapping inside its cells; reachable with
 * the keyboard, so it can be scrolled without a mouse.
 */
function TableScroll({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="tablescroll" role="region" aria-label={label} tabIndex={0}>
      {children}
    </div>
  );
}

export function BySport({ summary }: { summary: ProfileSummary }) {
  const [ever, setEver] = useState(false);
  const whole = useWhole();
  const rows = ever ? summary.all_time : summary.this_year;
  return (
    <section className="col">
      <div className="youhead">
        <h2>{t('you.bySport')}</h2>
        <div className="fitranges" role="group" aria-label={t('stats.period')}>
          {[false, true].map((all) => (
            <button key={String(all)} type="button" aria-pressed={ever === all} onClick={() => setEver(all)}>
              {all ? t('profile.allTime') : String(summary.year)}
            </button>
          ))}
        </div>
      </div>
      {rows.length === 0 ? (
        <p className="soft">{t('you.noSport')}</p>
      ) : (
        <TableScroll label={t('you.bySport')}>
          <table className="num">
            <thead>
              <tr>
                <th scope="col">{t('you.sport')}</th>
                <th scope="col">{t('feed.title')}</th>
                <th scope="col">{t('feed.stat.distance')}</th>
                <th scope="col">{t('feed.stat.time')}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((s) => {
                const sport = asSport(s.sport);
                return (
                  <tr key={s.sport}>
                    <th scope="row">
                      <span className="yousport">
                        <SportIcon sport={sport} />
                        {t(`sport.${sport}`)}
                      </span>
                    </th>
                    <td>{s.count.toLocaleString(locale)}</td>
                    <td>{s.distance_m ? whole(s.distance_m) : '—'}</td>
                    <td>{formatHoursMinutes(s.moving_s)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </TableScroll>
      )}
      {ever && summary.since && <p className="soft">{t('profile.since', { date: day(summary.since) })}</p>}
    </section>
  );
}

const EFFORTS: Record<string, MessageKey> = {
  '400m': 'effort.400m',
  half_mile: 'effort.half_mile',
  '1k': 'effort.1k',
  '1mile': 'effort.1mile',
  '2mile': 'effort.2mile',
  '5k': 'effort.5k',
  '10k': 'effort.10k',
  '15k': 'effort.15k',
  '20k': 'effort.20k',
  '10mile': 'effort.10mile',
  half_marathon: 'effort.half_marathon',
  marathon: 'effort.marathon',
};

export function Records({ summary }: { summary: ProfileSummary }) {
  const prefs = usePrefs();
  const format = useMemo(() => formatters(prefs), [prefs]);
  const records = summary.records.filter((r) => effortShown(r.distance_key, format.unit));
  return (
    <section className="col">
      <h2>{t('profile.records')}</h2>
      {records.length === 0 ? (
        <p className="soft">{t('profile.noRecords')}</p>
      ) : (
        <TableScroll label={t('profile.records')}>
          <table className="num">
            <thead>
              <tr>
                <th scope="col">{t('feed.stat.distance')}</th>
                <th scope="col">{t('feed.stat.time')}</th>
                <th scope="col">{t('feed.stat.pace')}</th>
                <th scope="col">{t('you.date')}</th>
              </tr>
            </thead>
            <tbody>
              {records.map((r) => {
                const label = EFFORTS[r.distance_key];
                return (
                  <tr key={r.distance_key}>
                    <th scope="row">{label ? t(label) : format.distance(r.distance_m)}</th>
                    <td>{formatDuration(r.time_s)}</td>
                    <td>{format.pace(r.distance_m / r.time_s)}</td>
                    <td>
                      <Link to={`/activities/${r.activity_id}`}>{day(r.date)}</Link>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </TableScroll>
      )}
    </section>
  );
}
