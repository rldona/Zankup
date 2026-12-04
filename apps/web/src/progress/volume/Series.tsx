/**
 * The streak on Progress (the app's Series, as Strava's Streaks): weeks in a row with at least one
 * activity, written as one of this week's figures. A click opens the month in a dialog: each day with
 * its sport (a click opens the activity) and, beside each week, whether it kept the streak, on a band
 * that runs through the streak to this week's mark.
 */
import {
  addDays,
  calendarQuery,
  isoDay,
  mondayOf,
  SPORT_ICONS,
  streakQuery,
  weekDays,
  weekMark,
  type CalendarDay,
  type WeekMark,
} from '@zankup/core';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router';

import { api } from '../../api';
import { Modal } from '../../detail/Tools';
import { locale, t } from '../../i18n';
import { MaterialIcon } from '../../MaterialIcon';
import { InfoTip } from '../../ui';
import { asSport, dayLetters, type Activities } from './format';

/** The streak as a figure (in a <dl>): "43 weeks", a button that opens its month. */
export function StreakFigure() {
  const streak = useQuery(streakQuery(api));
  const [open, setOpen] = useState(false);
  const weeks = streak.data?.weeks ?? 0;
  return (
    <div>
      <dt>{t('progress.streak')}</dt>
      <dd>
        <button
          type="button"
          className="link pstreak num"
          aria-haspopup="dialog"
          aria-label={`${t('progress.series')}: ${t('progress.streakWeeks', { count: weeks })}`}
          disabled={streak.isPending}
          onClick={() => setOpen(true)}
        >
          {streak.isPending ? '–' : t('progress.streakWeeks', { count: weeks })}
        </button>
        {open && (
          <Modal title={t('progress.series')} className="vmonthmodal" onClose={() => setOpen(false)}>
            <SeriesMonth />
          </Modal>
        )}
      </dd>
    </div>
  );
}

function SeriesMonth() {
  const [now] = useState(() => new Date());
  const today = isoDay(now);
  const [month, setMonth] = useState({ year: now.getFullYear(), month: now.getMonth() + 1 });
  const firstDay = isoDay(new Date(month.year, month.month - 1, 1, 12));
  const lastDay = addDays(isoDay(new Date(month.year, month.month, 1, 12)), -1);
  // The Monday-to-Sunday weeks that cover the month.
  const from = mondayOf(firstDay);
  const to = addDays(mondayOf(lastDay), 7);
  const calendar = useQuery(calendarQuery(api, { from, to }));
  const streak = useQuery(streakQuery(api)).data;
  const days = new Map(((calendar.data ?? []) as CalendarDay[]).map((d) => [d.day, d.activities]));
  const mondays: string[] = [];
  for (let d = from; d < to; d = addDays(d, 7)) mondays.push(d);
  const marks = mondays.map((m) =>
    weekMark(
      m,
      today,
      weekDays(m).some((d) => days.get(d)?.length),
      { since: streak?.since ?? null, weeks: streak?.weeks ?? 0 },
    ),
  );
  const title = new Date(month.year, month.month - 1, 15).toLocaleDateString(locale, {
    month: 'long',
    year: 'numeric',
  });
  const isThisMonth = month.year === now.getFullYear() && month.month === now.getMonth() + 1;
  const shift = (by: number) => {
    const d = new Date(month.year, month.month - 1 + by, 15);
    setMonth({ year: d.getFullYear(), month: d.getMonth() + 1 });
  };
  const band = (m: WeekMark | undefined) => m === 'streak' || m === 'current';

  return (
    <div className="vmonth">
      <div className="vmonthhead">
        <h3>{title}</h3>
        <button
          type="button"
          className="iconbtn"
          aria-label={t('progress.prevMonth')}
          title={t('progress.prevMonth')}
          onClick={() => shift(-1)}
        >
          <MaterialIcon name="chevron_left" />
        </button>
        <button
          type="button"
          className="iconbtn"
          aria-label={t('progress.nextMonth')}
          title={t('progress.nextMonth')}
          disabled={isThisMonth}
          onClick={() => shift(1)}
        >
          <MaterialIcon name="chevron_right" />
        </button>
        <InfoTip text={t('progress.streakInfo')} />
      </div>
      <dl className="vfigs">
        <div>
          <dt>{t('progress.yourStreak')}</dt>
          <dd>{t('progress.streakWeeks', { count: streak?.weeks ?? 0 })}</dd>
        </div>
        <div>
          <dt>{t('progress.streakActivities')}</dt>
          <dd className="num">{streak?.activities ?? 0}</dd>
        </div>
      </dl>
      {!streak?.weeks && <p className="note">{t('progress.noStreak')}</p>}

      <div className="vmonthgrid" role="table" aria-label={title} aria-busy={calendar.isPending}>
        <div className="vweek head" role="row">
          {dayLetters(weekDays(mondays[0] ?? from)).map((l, i) => (
            <span key={i} role="columnheader">
              {l}
            </span>
          ))}
          <span role="columnheader" />
        </div>
        {mondays.map((monday, w) => {
          const mark = marks[w] ?? 'future';
          const joinUp = band(mark) && band(marks[w - 1]);
          const joinDown = band(mark) && band(marks[w + 1]);
          return (
            <div key={monday} className="vweek" role="row">
              {weekDays(monday).map((day) => (
                <span key={day} role="cell">
                  <DayCell
                    day={day}
                    today={today}
                    inMonth={Number(day.slice(5, 7)) === month.month}
                    activities={days.get(day) ?? []}
                  />
                </span>
              ))}
              <span role="cell" className="vmark">
                {band(mark) && <i className={`vband${joinUp ? ' up' : ''}${joinDown ? ' down' : ''}`} />}
                <WeekBadge mark={mark} weeks={streak?.weeks ?? 0} />
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function WeekBadge({ mark, weeks }: { mark: WeekMark; weeks: number }) {
  if (mark === 'current')
    return (
      <span className="vtick current num" aria-label={t('progress.streakWeeks', { count: weeks })}>
        {weeks}
      </span>
    );
  if (mark === 'streak' || mark === 'done')
    return (
      <span className="vtick">
        <MaterialIcon name="check" />
      </span>
    );
  return <span className="vtick empty" />;
}

function DayCell({
  day,
  today,
  inMonth,
  activities,
}: {
  day: string;
  today: string;
  inMonth: boolean;
  activities: Activities;
}) {
  const n = Number(day.slice(8));
  const first = activities[0];
  if (!inMonth) return <span className="vday out">{n}</span>;
  if (first) {
    const names = activities.map((a) => a.name ?? t(`sport.${asSport(a.sport)}`)).join(', ');
    return (
      <Link
        to={`/activities/${first.id}`}
        className={`vday done${day === today ? ' today' : ''}`}
        aria-label={`${n}: ${names}`}
        title={names}
      >
        <MaterialIcon name={SPORT_ICONS[asSport(first.sport)]} />
        {activities.length > 1 && <i className="vplus" aria-hidden="true" />}
      </Link>
    );
  }
  return (
    <span className={`vday${day < today ? ' past' : day === today ? ' today' : ' ahead'}`}>
      <span className="num">{n}</span>
    </span>
  );
}
