/** Today's three columns: the last activity, last night and the goals, each leading to its screen. */
import {
  behind as behindPace,
  calendarQuery,
  daysBefore,
  formatDuration,
  formatHoursMinutes,
  goalsQuery,
  healthNightQuery,
  left,
  lastDay,
  relativeDay,
  routeThumbnail,
  SLEEP_LANES,
  sleepBlocks,
  type ActivitySummary,
  type GoalOut,
  type HealthDay,
  type MessageKey,
} from '@zankup/core';
import { useQuery } from '@tanstack/react-query';
import type { CSSProperties, ReactNode } from 'react';
import { Link } from 'react-router';

import { api } from '../api';
import { useActivityIntent } from '../detail/prefetch';
import { locale, t } from '../i18n';
import { MaterialIcon } from '../MaterialIcon';
import { asSport, goalValue, type Format } from '../progress/more/data';
import { SportGlyph } from '../SportIcon';
import { neat } from './neat';

export function More({ to, children }: { to: string; children: ReactNode }) {
  return (
    <Link to={to} className="golink">
      {children}
      <MaterialIcon name="chevron_right" />
    </Link>
  );
}

const shortDay = (day: string) =>
  new Date(`${day}T12:00:00`).toLocaleDateString(locale, { day: 'numeric', month: 'long' });

// --- the last activity --------------------------------------------------------------------------------

export function LastActivity({
  items,
  today,
  format,
}: {
  items: ActivitySummary[];
  today: string;
  format: Format;
}) {
  const last = lastDay(items);
  const a = last?.activities[0];
  // Their effort against the last four weeks' comes from the calendar, which has each one's load.
  const calendar = useQuery({
    ...calendarQuery(api, { from: daysBefore(today, 27), to: daysBefore(today, -1) }),
    enabled: !!a,
  });
  const intent = useActivityIntent();
  if (!last || !a) return null;

  const sport = asSport(a.sport);
  const name = a.name ?? t(`sport.${sport}`);
  const when = relativeDay(last.day, today);
  const route = routeThumbnail(a.route, 400, 260, 18);
  const moving = a.moving_s ?? a.duration_s;
  const pace = sport === 'run' || sport === 'walk';
  const figures: [MessageKey, string][] = [];
  if (a.distance_m) figures.push(['feed.stat.distance', format.distance(a.distance_m)]);
  figures.push(['feed.stat.time', formatDuration(moving)]);
  if (a.distance_m && moving && sport !== 'swim')
    figures.push([pace ? 'feed.stat.pace' : 'feed.stat.speed', format.speedFor(a.distance_m / moving, pace)]);
  else if (a.avg_hr) figures.push(['feed.stat.hr', t('today.bpm', { value: a.avg_hr })]);

  const loads = (calendar.data ?? []).flatMap((d) => d.activities);
  const load = loads.find((l) => l.id === a.id)?.load;
  const others = loads.flatMap((l) => (l.id !== a.id && l.load != null ? [l.load] : []));
  const also = last.activities.slice(1);
  return (
    <article className="col" style={{ '--sport': `var(--${sport})` } as CSSProperties}>
      <h2>
        {when === 'today'
          ? t('today.lastToday', { name })
          : when === 'yesterday'
            ? t('today.lastYesterday', { name })
            : t('today.lastOn', { name, date: shortDay(last.day) })}
      </h2>
      {route ? (
        <svg className="route" viewBox="0 0 400 260" role="img" aria-label={t('today.route')}>
          <polyline points={route} />
        </svg>
      ) : (
        <div className="noroute" aria-hidden="true">
          <SportGlyph sport={sport} />
        </div>
      )}
      <Figures figures={figures.map(([label, value]) => [t(label), value])} />
      {load != null && others.length >= 5 && (
        <p className="soft">
          {t('today.effort', {
            load: Math.round(load),
            average: Math.round(others.reduce((sum, l) => sum + l, 0) / others.length),
          })}
        </p>
      )}
      {also.length > 0 && (
        <p className="soft">
          {t('today.also')}{' '}
          {also.map((b, i) => (
            <span key={b.id}>
              {i > 0 && ', '}
              <Link to={`/activities/${b.id}`} {...intent(b.id)}>
                {b.name ?? t(`sport.${asSport(b.sport)}`)}
              </Link>
            </span>
          ))}
        </p>
      )}
      <Link to={`/activities/${a.id}`} className="golink" {...intent(a.id)}>
        {t('today.openActivity')}
        <MaterialIcon name="chevron_right" />
      </Link>
    </article>
  );
}

function Figures({ figures }: { figures: [label: string, value: string][] }) {
  return (
    <dl className="dayfigs">
      {figures.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

// --- last night ---------------------------------------------------------------------------------------

/** The night of today or, until it arrives, yesterday's; an older one is not news. */
export function LastNight({ days, today }: { days: HealthDay[]; today: string }) {
  const day = days.findLast((d) => d.sleep && d.day >= daysBefore(today, 1));
  const night = useQuery({ ...healthNightQuery(api, day?.day ?? today), enabled: !!day });
  const sleep = day?.sleep;
  if (!day || !sleep) return null;
  const clock = (iso: string) => {
    const at = new Date(new Date(iso).getTime() + (sleep.utc_offset_s ?? 0) * 1000);
    return `${at.getUTCHours()}:${String(at.getUTCMinutes()).padStart(2, '0')}`;
  };
  const asleep = sleep.asleep_s ?? 0;
  const stages: [string, string][] = (['deep', 'rem', 'awake'] as const).flatMap((s) => {
    const seconds = sleep[`${s}_s`];
    return seconds == null ? [] : [[t(`health.stage.${s}`), formatHoursMinutes(seconds)] as [string, string]];
  });
  const blocks = sleepBlocks(night.data?.stages ?? []);
  const total = blocks.reduce((end, b) => Math.max(end, b.end), 0);
  return (
    <article className="col">
      <h2>
        {day.day !== today
          ? t('today.sleepOn', { day: shortDay(day.day) })
          : sleep.score != null
            ? t('today.sleepScore', { score: sleep.score })
            : t('today.sleepTime', { time: formatHoursMinutes(asleep) })}
      </h2>
      <div className="nightbox">
        {total > 0 && (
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
        )}
        <p>
          <span>{clock(sleep.start_utc)}</span>
          <b>{formatHoursMinutes(asleep)}</b>
          <span>{clock(sleep.end_utc)}</span>
        </p>
      </div>
      {stages.length > 0 && <Figures figures={stages} />}
      <More to="/health">{t('today.openHealth')}</More>
    </article>
  );
}

// --- goals --------------------------------------------------------------------------------------------

export function GoalsColumn({
  today,
  format,
  title = t('today.goals'),
}: {
  today: string;
  format: Format;
  title?: string;
}) {
  const goals = useQuery(goalsQuery(api));
  if (!goals.data) return null;
  return (
    <article className="col goalscol">
      <h2>{title}</h2>
      {goals.data.length === 0 ? (
        <>
          <p className="soft">{t('today.noGoals')}</p>
          <More to="/goals?new=1">{t('goals.add')}</More>
        </>
      ) : (
        <>
          <ul>
            {goals.data.slice(0, 4).map((goal) => (
              <Goal key={goal.id} goal={goal} today={today} format={format} />
            ))}
          </ul>
          <More to="/goals">{t('today.openGoals')}</More>
        </>
      )}
    </article>
  );
}

function Goal({ goal, today, format }: { goal: GoalOut; today: string; format: Format }) {
  const value = (n: number) =>
    neat(goal.metric === 'time' ? formatHoursMinutes(n) : goalValue(goal.metric, n, format));
  const rest = left(goal);
  const done = rest <= 0;
  const late = !done && behindPace(goal, today) > 0 && goal.projection < goal.target;
  const what = goal.sport
    ? t(`sport.${asSport(goal.sport)}`)
    : t(`goals.metric.${goal.metric}` as MessageKey);
  return (
    <li className={late ? 'late' : undefined}>
      <p>
        <b>{t(`today.goal.${goal.period}` as MessageKey, { what })}</b>
        <span>{t('today.goalOf', { current: value(goal.current), target: value(goal.target) })}</span>
      </p>
      <div className="todaybar" aria-hidden="true">
        <i style={{ width: `${Math.min(100, (goal.current / goal.target) * 100)}%` }} />
      </div>
      <small>
        {done
          ? t('goals.done')
          : late || goal.current <= 0
            ? t('today.goalLeft', { value: value(rest) })
            : t(goal.projection >= goal.target ? 'goals.onTrack' : 'goals.behind', {
                projection: value(goal.projection),
              })}
      </small>
    </li>
  );
}
