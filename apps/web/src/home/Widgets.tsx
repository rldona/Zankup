/**
 * Home's widgets on the web (OS-904, docs/web-redesign.md): rows of figures between hairlines instead
 * of cards and gauges. In the main column the form (training load, VO₂ max, FTP, each with its trend)
 * and the last activity; beside it today's readiness and vitals, the Coach's line for the week and the
 * last seven days by sport. Steps show once, in today's rows. The working-out is shared with the app in
 * `packages/core` (domain/home.ts).
 */
import {
  activitiesQuery,
  aiStatusQuery,
  dayHeading,
  daysBefore,
  estimatesQuery,
  fitnessQuery,
  formatDuration,
  formatHoursMinutes,
  formatters,
  formLabel,
  healthAverage,
  healthDaysQuery,
  isoDay,
  lastSevenDays,
  localStart,
  meQuery,
  SPORTS,
  weeklyReportsQuery,
  type ActivitySummary,
  type Sport,
} from '@zankup/core';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import { Link } from 'react-router';

import { api } from '../api';
import { Trend } from '../charts/static';
import { useActivityIntent } from '../detail/prefetch';
import { locale, t } from '../i18n';
import { MaterialIcon } from '../MaterialIcon';
import { usePrefs } from '../prefs';
import { CardSkeleton, Pulse } from '../Skeleton';

type Format = ReturnType<typeof formatters>;

const asSport = (value: string): Sport =>
  (SPORTS as readonly string[]).includes(value) ? (value as Sport) : 'other';

const round = (n: number) => Math.round(n).toLocaleString(locale);

function useToday() {
  const [today] = useState(() => isoDay(new Date()));
  return today;
}

function useFormat() {
  const prefs = usePrefs();
  return useMemo(() => formatters(prefs), [prefs]);
}

/** The feed's first page and the last week's health days, shared by the widgets (one request each). */
function useHomeData(today: string) {
  const feed = useInfiniteQuery(activitiesQuery(api));
  // `end` is exclusive: tomorrow, so today's figures come too.
  const health = useQuery(healthDaysQuery(api, daysBefore(today, 6), daysBefore(today, -1)));
  const items = useMemo(() => feed.data?.pages.flatMap((p) => p.items) ?? [], [feed.data]);
  return { feed, health, items };
}

// --- today ------------------------------------------------------------------------------------------

/**
 * Today's readiness as the side column's hero figure, then sleep, resting heart rate, HRV and steps,
 * each with its week's average. Yesterday's while today has nothing yet; nothing at all without either.
 */
export function TodayHealth() {
  const today = useToday();
  const { health } = useHomeData(today);
  const days = health.data ?? [];
  const has = (d: (typeof days)[number]) => d.sleep || d.steps || d.resting_hr || d.hrv || d.readiness;
  const day =
    days.find((d) => d.day === today && has(d)) ?? days.find((d) => d.day === daysBefore(today, 1) && has(d));
  if (!day) return null;
  const heading = dayHeading(day.day, today) === 'today' ? t('home.today') : t('home.yesterday');
  const average = (metric: 'resting_hr' | 'hrv' | 'steps', unit = '') => {
    const value = healthAverage(days, metric);
    return value == null ? undefined : t('home.average', { value: `${round(value)}${unit}` });
  };
  const bpm = ` ${t('progress.bpm')}`;
  const sleep = day.sleep?.asleep_s;
  return (
    <section className="hsection" aria-labelledby="h-today">
      <h2 id="h-today">{heading}</h2>
      {day.readiness && (
        <p className="sidehero">
          <b className="hero num">{day.readiness.score}</b>
          <span className="note">{t('health.readiness')}</span>
        </p>
      )}
      <div className="hrows">
        <FigureRow
          label={t('home.sleep')}
          value={sleep ? formatHoursMinutes(sleep) : '—'}
          note={day.sleep?.score != null ? String(day.sleep.score) : undefined}
        />
        <FigureRow
          label={t('health.restingHr')}
          value={day.resting_hr ? `${round(day.resting_hr.value)}${bpm}` : '—'}
          note={average('resting_hr')}
        />
        <FigureRow
          label={t('home.hrv')}
          value={day.hrv ? `${round(day.hrv.value)} ms` : '—'}
          note={average('hrv')}
        />
        <FigureRow
          label={t('home.steps')}
          value={day.steps ? round(day.steps.value) : '—'}
          note={average('steps')}
        />
      </div>
    </section>
  );
}

// --- form -------------------------------------------------------------------------------------------

/** The training load, VO₂ max and FTP as rows: name and note, the figure, its trend, a way in. */
export function Form() {
  const estimates = useQuery(estimatesQuery(api));
  const fitness = useQuery(fitnessQuery(api, {}));
  const me = useQuery(meQuery(api));
  const vdot = estimates.data?.find((e) => e.kind === 'vdot');
  const ftp = estimates.data?.find((e) => e.kind === 'ftp');
  const weight = me.data?.weight_kg;
  const series = fitness.data ?? [];
  const now = series.at(-1);
  // The last eight weeks of freshness, a point a week.
  const load = series.slice(-57).filter((_, i, all) => (all.length - 1 - i) % 7 === 0);
  if (!now && !vdot && !ftp) return null;
  return (
    <section className="hsection" aria-labelledby="h-form">
      <h2 id="h-form">{t('home.form')}</h2>
      <div className="hrows">
        {now && (
          <TrendRow
            to="/progress/fitness"
            name={t('home.load')}
            note={`${t('stats.ctl')} ${now.ctl.toFixed(0)} · ${t('stats.atl')} ${now.atl.toFixed(0)}`}
            value={now.tsb > 0 ? `+${now.tsb.toFixed(0)}` : now.tsb.toFixed(0)}
            unit={t(formLabel(now.tsb))}
            values={load.map((p) => p.tsb)}
          />
        )}
        {vdot && (
          <TrendRow
            to="/estimates"
            name={t('home.vo2')}
            note={t('home.vo2Note')}
            value={vdot.value.toFixed(0)}
            values={vdot.history.map((p) => p.value)}
          />
        )}
        {ftp && (
          <TrendRow
            to="/estimates"
            name={t('home.ftp')}
            note={
              weight
                ? t('home.perKg', {
                    value: (ftp.value / weight).toLocaleString(locale, { maximumFractionDigits: 1 }),
                  })
                : undefined
            }
            value={`${Math.round(ftp.value)}`}
            unit="W"
            values={ftp.history.map((p) => p.value)}
          />
        )}
      </div>
    </section>
  );
}

// --- the last activity --------------------------------------------------------------------------------

export function LastActivity() {
  const today = useToday();
  const format = useFormat();
  const { feed, items } = useHomeData(today);
  const intent = useActivityIntent();
  const last = items[0];
  if (!feed.isFetched && !last)
    return (
      <Pulse>
        <CardSkeleton lines={2} />
      </Pulse>
    );
  return (
    <section className="hsection" aria-labelledby="h-last">
      <div className="hhead">
        <h2 id="h-last">{t('latest.title')}</h2>
        <Link to="/activities" className="note">
          {t('home.seeAll')}
        </Link>
      </div>
      {last ? (
        <div className="hrows">
          <ActivityRow activity={last} format={format} intent={intent(last.id)} />
        </div>
      ) : (
        feed.isSuccess && <p className="note">{t('home.empty')}</p>
      )}
    </section>
  );
}

function ActivityRow({
  activity: a,
  format,
  intent,
}: {
  activity: ActivitySummary;
  format: Format;
  intent: ReturnType<ReturnType<typeof useActivityIntent>>;
}) {
  const sport = asSport(a.sport);
  const local = localStart(a.start_utc, a.timezone);
  const date = new Date(`${local.slice(0, 10)}T12:00:00`);
  const when = [
    t(`sport.${sport}`),
    date.toLocaleDateString(locale, { weekday: 'short', day: 'numeric', month: 'short' }),
    local.slice(11, 16),
  ].join(' · ');
  const figures: [string, string][] = [
    ...(a.distance_m ? [[t('feed.stat.distance'), format.distance(a.distance_m)] as [string, string]] : []),
    [t('feed.stat.time'), formatDuration(a.moving_s ?? a.duration_s)],
    ...(a.avg_power
      ? [[t('activity.power'), `${a.avg_power} W`] as [string, string]]
      : a.avg_hr
        ? [[t('feed.stat.hr'), `${a.avg_hr} ${t('progress.bpm')}`] as [string, string]]
        : []),
  ];
  return (
    <Link
      to={`/activities/${a.id}`}
      className="hrow lastact"
      style={{ '--sport': `var(--${sport})` } as CSSProperties}
      {...intent}
    >
      <span className="hname">
        <b>
          <i className="sdot" aria-hidden="true" />
          {a.name ?? t(`sport.${sport}`)}
        </b>
        <small>{when}</small>
      </span>
      {figures.map(([label, value]) => (
        <span key={label} className="hfig">
          <small>{label}</small>
          <b className="num">{value}</b>
        </span>
      ))}
      <Chevron />
    </Link>
  );
}

// --- the Coach's line -------------------------------------------------------------------------------

/** One line from the Coach's last weekly report, when the assistant is on and has written one. */
export function CoachLine() {
  const ai = useQuery({ ...aiStatusQuery(api), retry: false });
  const on = !!(ai.data?.available && ai.data.enabled);
  const reports = useQuery({ ...weeklyReportsQuery(api), enabled: on, retry: false });
  const report = reports.data?.find((r) => r.status === 'done' && (r.recommendation || r.headline));
  if (!on || !report) return null;
  return (
    <section className="hsection" aria-labelledby="h-coach">
      <h2 id="h-coach">{t('home.coachWeek')}</h2>
      <p className="coachline">{report.recommendation ?? report.headline}</p>
      <Link to="/coach" className="note">
        {t('home.readReport')}
      </Link>
    </section>
  );
}

// --- the last seven days ------------------------------------------------------------------------------

export function LastSevenDays() {
  const today = useToday();
  const format = useFormat();
  const { items } = useHomeData(today);
  const sports = lastSevenDays(items, today, asSport);
  if (!sports.length) return null;
  return (
    <section className="hsection" aria-labelledby="last7">
      <h2 id="last7">{t('home.last7')}</h2>
      <div className="hrows">
        {sports.map((s) => (
          <FigureRow
            key={s.sport}
            sport={s.sport}
            label={`${t(`sport.${s.sport}`)} · ${s.count}`}
            value={s.distance > 0 ? format.distance(s.distance) : formatHoursMinutes(s.moving)}
          />
        ))}
      </div>
    </section>
  );
}

// --- pieces -------------------------------------------------------------------------------------------

function Chevron() {
  return (
    <span className="hchev" aria-hidden="true">
      <MaterialIcon name="chevron_right" />
    </span>
  );
}

/** A label on the left, the figure and its note on the right. */
function FigureRow({
  label,
  value,
  note,
  sport,
}: {
  label: string;
  value: string;
  note?: string;
  sport?: Sport;
}) {
  return (
    <div
      className="hrow figrow"
      style={sport ? ({ '--sport': `var(--${sport})` } as CSSProperties) : undefined}
    >
      <span>
        {sport && <i className="sdot" aria-hidden="true" />}
        {label}
      </span>
      <span className="num">
        <b>{value}</b>
        {note && <span className="note"> · {note}</span>}
      </span>
    </div>
  );
}

/** A metric that leads to its page: name and note, the figure (with its unit or label), its trend. */
function TrendRow({
  to,
  name,
  note,
  value,
  unit,
  values,
}: {
  to: string;
  name: string;
  note?: ReactNode;
  value: string;
  unit?: string;
  values: number[];
}) {
  return (
    <Link to={to} className="hrow trendrow">
      <span className="hname">
        <b>{name}</b>
        {note && <small>{note}</small>}
      </span>
      <span className="hval num">
        <b>{value}</b>
        {unit && <small> {unit}</small>}
      </span>
      <Trend values={values} />
      <Chevron />
    </Link>
  );
}
