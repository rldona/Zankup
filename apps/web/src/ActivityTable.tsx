import { formatDuration, formatters, localStart, usesPace, type ActivitySummary } from '@zankup/core';
import { Fragment, type CSSProperties, type ReactNode } from 'react';
import { NavLink } from 'react-router';

import { t } from './i18n';
import { GoalReachedTag } from './detail/GoalReached';
import { useActivityIntent } from './detail/prefetch';
import { workoutTypeSuffix } from './detail/workoutTypes';
import { asSport } from './progress/more/data';

type Format = ReturnType<typeof formatters>;

/** A group of rows under its own heading row (the feed's months); without a heading, rows alone. */
export type ActivityGroup = { key: string; heading?: ReactNode; items: ActivitySummary[] };

/**
 * Activities as a dense table (docs/web-redesign.md): date, name, sport (with a strength workout's
 * type), distance, time, pace and heart rate, figures to the right. The name is the row's link and the whole row takes the click. The feed
 * groups it by month, the search shows its results in it.
 */
export function ActivityTable({
  groups,
  format,
  search = '',
  label,
  date,
  sportColumn = true,
  ascent = false,
}: {
  groups: ActivityGroup[];
  format: Format;
  /** The list's own query (the feed's sport), kept on the way into an activity. */
  search?: string;
  label: string;
  /** How a row's date reads (the feed's month is in its heading, a search's is not). */
  date: (start: string) => string;
  sportColumn?: boolean;
  ascent?: boolean;
}) {
  const all = groups.flatMap((g) => g.items);
  // A list of rides reads in speed; a mixed one in pace (each row in its own sport's unit).
  const speedOnly = all.length > 0 && all.every((a) => !usesPace(asSport(a.sport)));
  const columns = 6 + (sportColumn ? 1 : 0) + (ascent ? 1 : 0);
  return (
    <div className="scroll atablewrap" tabIndex={0} role="region" aria-label={label}>
      <table className="atable num">
        <thead>
          <tr>
            <th scope="col">{t('search.date')}</th>
            <th scope="col">{t('search.name')}</th>
            {sportColumn && (
              <th scope="col" className="wide">
                {t('activity.sport')}
              </th>
            )}
            <th scope="col" className="num">
              {t('feed.stat.distance')}
            </th>
            <th scope="col" className="num">
              {t('feed.stat.time')}
            </th>
            <th scope="col" className="num">
              {t(speedOnly ? 'feed.stat.speed' : 'feed.stat.pace')}
            </th>
            {ascent && (
              <th scope="col" className="num wide">
                {t('feed.stat.ascent')}
              </th>
            )}
            <th scope="col" className="num wide">
              {t('feed.stat.hr')}
            </th>
          </tr>
        </thead>
        <tbody>
          {groups.map((group) => (
            <Fragment key={group.key}>
              {group.heading && (
                <tr className="agroup">
                  <td colSpan={columns}>{group.heading}</td>
                </tr>
              )}
              {group.items.map((a) => (
                <Row
                  key={a.id}
                  activity={a}
                  format={format}
                  search={search}
                  date={date}
                  sportColumn={sportColumn}
                  ascent={ascent}
                />
              ))}
            </Fragment>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Row({
  activity: a,
  format,
  search,
  date,
  sportColumn,
  ascent,
}: {
  activity: ActivitySummary;
  format: Format;
  search: string;
  date: (start: string) => string;
  sportColumn: boolean;
  ascent: boolean;
}) {
  const sport = asSport(a.sport);
  const time = a.moving_s ?? a.duration_s;
  const name = a.name ?? t(`sport.${sport}`);
  // Resting on the row fetches its page (OS-1013).
  const intent = useActivityIntent();
  const dot = <span className="sdot" style={{ '--sport': `var(--${sport})` } as CSSProperties} />;
  return (
    <tr>
      <td className="muted">{date(localStart(a.start_utc, a.timezone))}</td>
      <td className="aname">
        {!sportColumn && dot}
        <NavLink
          to={{ pathname: `/activities/${a.id}`, search }}
          className={({ isActive }) => (isActive ? 'on' : '')}
          {...intent(a.id)}
        >
          {name}
        </NavLink>
        {!sportColumn && <span className="muted">{workoutTypeSuffix(a)}</span>}
        <GoalReachedTag goals={a.goals_reached} />
      </td>
      {sportColumn && (
        <td className="wide">
          {dot}
          {t(`sport.${sport}`)}
          <span className="muted">{workoutTypeSuffix(a)}</span>
        </td>
      )}
      <td className="num">{a.distance_m ? format.distance(a.distance_m) : '—'}</td>
      <td className="num">{formatDuration(time)}</td>
      <td className="num">
        {a.distance_m && time ? format.speedFor(a.distance_m / time, usesPace(sport)) : '—'}
      </td>
      {ascent && <td className="num wide">{a.ascent_m ? format.elevation(a.ascent_m) : '—'}</td>}
      <td className="num wide">{a.avg_hr ? `${a.avg_hr} bpm` : '—'}</td>
    </tr>
  );
}
