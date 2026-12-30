/**
 * The top of Today: what the day asks for in one sentence, the readiness and what it is made of, and the
 * week drawn as the brand's wave, one arch per day, filled up to today.
 */
import {
  formatHoursMinutes,
  readinessLevel,
  weekEffort,
  type ActivitySummary,
  type HealthDay,
  type MessageKey,
  type Week,
} from '@zankup/core';
import type { ReactNode } from 'react';
import { Link } from 'react-router';

import { locale, t } from '../i18n';
import { asSport, type Format } from '../progress/more/data';
import { SportGlyph } from '../SportIcon';
import { dayArches } from './wave';

const capital = (text: string) => text.charAt(0).toLocaleUpperCase(locale) + text.slice(1);

/** The day's conclusion: the readiness when there is one, else how the week is going. */
function headline(readiness: HealthDay['readiness'], week: Week | undefined, today: string): string {
  if (readiness) return t(`today.ready.${readinessLevel(readiness.score)}`);
  if (week?.days.find((d) => d.date === today)?.activities.length) return t('today.trained');
  return week ? t('today.week', { count: week.this_week.count }) : t('nav.today');
}

/** Today's HRV against the average of the days before it (five at least, or there is none to speak of). */
function hrvLine(days: HealthDay[], today: string): string | null {
  const now = days.find((d) => d.day === today)?.hrv?.value;
  const before = days.flatMap((d) => (d.day < today && d.hrv ? [d.hrv.value] : []));
  if (now == null || before.length < 5) return null;
  const value = Math.round(now);
  const diff = value - Math.round(before.reduce((sum, v) => sum + v, 0) / before.length);
  if (diff === 0) return t('today.hrvSame', { value });
  return t(diff > 0 ? 'today.hrvAbove' : 'today.hrvBelow', { value, diff: Math.abs(diff) });
}

export function Hero({
  today,
  days,
  week,
  items,
  format,
  loading,
  fresh,
  children,
}: {
  today: string;
  days: HealthDay[];
  week: Week | undefined;
  items: ActivitySummary[];
  format: Format;
  loading: boolean;
  /** A new account, with no activities yet. */
  fresh: boolean;
  children?: ReactNode;
}) {
  const day = days.find((d) => d.day === today);
  const readiness = day?.readiness ?? null;
  const slept = day?.sleep?.asleep_s;
  const done = week?.days.find((d) => d.date === today)?.activities ?? [];
  const lines = [
    slept ? t('today.slept', { time: formatHoursMinutes(slept) }) : null,
    hrvLine(days, today),
    done.length
      ? t('today.done', { names: done.map((a) => a.name ?? t(`sport.${asSport(a.sport)}`)).join(', ') })
      : null,
  ].filter(Boolean);
  const title = loading
    ? t('nav.today')
    : fresh && !readiness
      ? t('today.new')
      : headline(readiness, week, today);
  return (
    <section className="hero" aria-busy={loading}>
      <div className="wrap">
        <div className="herotop">
          <div className="herotext">
            <p className="herodate">
              {capital(
                new Date(`${today}T12:00:00`).toLocaleDateString(locale, {
                  weekday: 'long',
                  day: 'numeric',
                  month: 'long',
                }),
              )}
            </p>
            <h1>{title}</h1>
            {fresh && !readiness && !loading ? (
              <p className="lead">{t('today.newNote')}</p>
            ) : (
              lines.length > 0 && <p className="lead">{lines.join(' ')}</p>
            )}
          </div>
          {day && readiness && <Readiness day={day} readiness={readiness} />}
        </div>
        {!fresh && week && <WeekWave week={week} today={today} items={items} format={format} />}
        {children}
      </div>
    </section>
  );
}

function Readiness({ day, readiness }: { day: HealthDay; readiness: NonNullable<HealthDay['readiness']> }) {
  const signed = (n: number) => (n > 0 ? `+${n}` : String(n).replace('-', '−'));
  const parts: [MessageKey, number | null, string | null][] = [
    ['home.hrv', readiness.hrv, day.hrv && `${Math.round(day.hrv.value)} ms`],
    [
      'today.pulse',
      readiness.resting_hr,
      day.resting_hr && t('home.resting', { value: Math.round(day.resting_hr.value) }),
    ],
    ['health.sleep', readiness.sleep, day.sleep?.asleep_s ? formatHoursMinutes(day.sleep.asleep_s) : null],
    ['today.freshness', readiness.form, day.tsb == null ? null : signed(Math.round(day.tsb))],
  ];
  return (
    <section className="readiness" aria-label={t('health.readiness')}>
      <p className="score">
        <b>{readiness.score}</b>
        <span>{t('health.readiness')}</span>
      </p>
      <dl>
        {parts.map(([label, value, note]) =>
          value == null ? null : (
            <div key={label}>
              <dt>{t(label)}</dt>
              <dd>{value}</dd>
              <dd className="todaybar" aria-hidden="true">
                <i style={{ width: `${Math.max(0, Math.min(100, value))}%` }} />
              </dd>
              {note && <dd className="partnote">{note}</dd>}
            </div>
          ),
        )}
      </dl>
    </section>
  );
}

function WeekWave({
  week,
  today,
  items,
  format,
}: {
  week: Week;
  today: string;
  items: ActivitySummary[];
  format: Format;
}) {
  const at = week.days.findIndex((d) => d.date === today);
  const past = at < 0 ? week.days.length : at + 1;
  const byId = new Map(items.map((a) => [a.id, a]));
  /** What the day added: its distance, or its time when none of it has one. */
  const amount = (ids: number[]) => {
    const known = ids.flatMap((id) => byId.get(id) ?? []);
    const distance = known.reduce((sum, a) => sum + (a.distance_m ?? 0), 0);
    const time = known.reduce((sum, a) => sum + (a.moving_s ?? a.duration_s), 0);
    return distance > 0 ? format.distance(distance) : time > 0 ? formatHoursMinutes(time) : null;
  };
  const usual = weekEffort(week).average;
  const time = formatHoursMinutes(week.this_week.moving_s);
  return (
    <section className="weekwave" aria-labelledby="week-title">
      <h2 id="week-title" className="vh">
        {t('week.title')}
      </h2>
      <div className="wavebox">
        <svg viewBox="-34 0 1468 420" fill="none" strokeWidth="64" aria-hidden="true">
          {past < 7 && <path className="ahead" d={dayArches(past, 7)} />}
          <path className="donepath" d={dayArches(0, past)} />
        </svg>
        <ol>
          {week.days.map((day) => {
            const date = new Date(`${day.date}T12:00:00`);
            const short = capital(date.toLocaleDateString(locale, { weekday: 'short' }).replace('.', ''));
            const first = day.activities[0];
            const state = day.date === today ? 'today' : day.date > today ? 'future' : undefined;
            const label = (
              <span className="dayname">
                {day.date === today ? t('week.today') : short}{' '}
                <span className="daynum">{date.getDate()}</span>
              </span>
            );
            if (!first)
              return (
                <li key={day.date} className={state}>
                  {label}
                </li>
              );
            const total = amount(day.activities.map((a) => a.id));
            const names = day.activities.map((a) => a.name ?? t(`sport.${asSport(a.sport)}`)).join(', ');
            const sports = [...new Set(day.activities.map((a) => asSport(a.sport)))].slice(0, 2);
            return (
              <li key={day.date} className={state}>
                <Link to={`/activities/${first.id}`}>
                  {label}
                  <span className="vh">{names}</span>
                  <span className="daysports">
                    {sports.map((sport) => (
                      <SportGlyph key={sport} sport={sport} />
                    ))}
                  </span>
                  {total && <span className="daytotal">{total}</span>}
                </Link>
              </li>
            );
          })}
        </ol>
      </div>
      <p className="weekline">
        <strong>
          {usual > 0
            ? t('today.weekUsual', { time, usual: formatHoursMinutes(usual) })
            : t('today.weekTime', { time })}
        </strong>
        <span>
          {t('today.daysLeft', { count: week.days.length - past })}
          {week.streak_weeks > 0 && ` ${t('today.streak', { count: week.streak_weeks })}`}
        </span>
      </p>
    </section>
  );
}
