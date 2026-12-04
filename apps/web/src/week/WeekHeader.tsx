import { formatHoursMinutes, formatters, SPORTS, weekEffort, weekQuery, type Sport } from '@zankup/core';
import { useQuery } from '@tanstack/react-query';
import { useMemo, useState, type CSSProperties } from 'react';
import { Link } from 'react-router';

import { api } from '../api';
import { locale, t } from '../i18n';
import { usePrefs } from '../prefs';
import { localToday } from './today';

const asSport = (value: string): Sport =>
  (SPORTS as readonly string[]).includes(value) ? (value as Sport) : 'other';

/**
 * "This week" (OS-217, docs/web-redesign.md): the time trained so far as the hero figure, against a
 * usual week (the previous twelve's average) with a thin bar under it; then the seven days as a strip
 * of text, each activity a link with its sport's dot and name (the day and the activity's own name
 * for screen readers and in its tooltip), today marked by an accent bar; and the week's
 * other figures. Neutral throughout: a week behind its usual pace is a fact, not an alarm.
 */
export function WeekHeader() {
  const [today] = useState(localToday);
  const week = useQuery(weekQuery(api, today));
  const prefs = usePrefs();
  const format = useMemo(() => formatters(prefs), [prefs]);
  if (!week.data) return null;
  const { days, this_week: totals, streak_weeks: streak } = week.data;
  const effort = weekEffort(week.data);
  return (
    <section className="week" aria-labelledby="week-title">
      <div className="hhead">
        <h2 id="week-title">{t('week.title')}</h2>
        {streak > 0 && <span className="note">{t('week.streak', { count: streak })}</span>}
      </div>
      <p className="whero">
        <b className="hero num">{formatHoursMinutes(totals.moving_s)}</b>
        {effort.share != null && (
          <span className="note">{t('home.ofUsual', { average: formatHoursMinutes(effort.average) })}</span>
        )}
      </p>
      {effort.share != null && (
        <div
          className="thinbar"
          role="progressbar"
          aria-label={t('home.vsUsual')}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.min(100, effort.share)}
          aria-valuetext={`${effort.share} %`}
        >
          <i style={{ width: `${Math.min(100, effort.share)}%` }} />
        </div>
      )}
      <ol className="days">
        {days.map((day) => {
          const date = new Date(`${day.date}T12:00:00`);
          const weekday = date.toLocaleDateString(locale, { weekday: 'short' }).replace(/\.$/, '');
          const long = date.toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long' });
          const state = day.date === today ? 'today' : day.date > today ? 'future' : '';
          return (
            <li key={day.date} className={state || undefined}>
              <span className="dlabel">
                {state === 'today' ? t('week.today') : weekday} <span className="num">{date.getDate()}</span>
              </span>
              {day.activities.map((a) => {
                const sport = asSport(a.sport);
                const name = a.name ?? t(`sport.${sport}`);
                return (
                  <Link
                    key={a.id}
                    to={`/activities/${a.id}`}
                    className="dact"
                    style={{ '--sport': `var(--${sport})` } as CSSProperties}
                    title={name}
                  >
                    <i className="sdot" aria-hidden="true" />
                    {t(`sport.${sport}`)}
                    {/* Its name begins with what shows, as WCAG 2.5.3 asks; the day and activity follow. */}
                    <span className="visually-hidden">{` · ${long}: ${name}`}</span>
                  </Link>
                );
              })}
            </li>
          );
        })}
      </ol>
      <dl className="weekfigs num">
        <div>
          <dt>{t('feed.title')}</dt>
          <dd>{totals.count}</dd>
        </div>
        <div>
          <dt>{t('feed.stat.distance')}</dt>
          <dd>{format.distance(totals.distance_m)}</dd>
        </div>
        <div>
          <dt>{t('feed.stat.ascent')}</dt>
          <dd>{format.elevation(totals.ascent_m)}</dd>
        </div>
      </dl>
    </section>
  );
}
