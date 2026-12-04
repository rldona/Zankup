/**
 * Relative effort on Progress (as Strava's, as the app's): the card with this week's score, whether it
 * is in the range of the three weeks before, last week's score and both weeks built up day by day; the
 * page with a week on a panel of its status's colour (its score, what it means, its days as bars), the
 * twelve weeks around it with the range each was judged against, and the week's activities.
 */
import {
  addDays,
  cumulative,
  formatHoursMinutes,
  isoDay,
  monthLabels,
  weekDays,
  type EffortWeek,
} from '@zankup/core';
import type { EChartsType } from 'echarts/core';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router';

import { EChart } from '../../charts/EChart';
import { locale, t } from '../../i18n';
import { MaterialIcon } from '../../MaterialIcon';
import { ChartSkeleton, Pulse } from '../../Skeleton';
import { useResolvedTheme } from '../../theme';
import { InfoTip } from '../../ui';
import {
  asSport,
  at,
  dayLetter,
  palette,
  useCalendarDays,
  useEffortDays,
  useEffortWeeks,
  useToday,
  type CalendarActivities,
} from './data';
import { IndicatorRow, IndicatorSkeleton } from '../rows';
import { sportDot } from '../volume/format';

const WEEKS = 52;
const WINDOW = 12;
const longDate = (iso: string) =>
  at(iso).toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric' });

export function EffortCard() {
  const { weeks, isPending } = useEffortWeeks(2);
  const days = useEffortDays();
  const today = useToday();
  if (isPending || days.isPending) return <IndicatorSkeleton />;
  const now = weeks.at(-1);
  const before = weeks.at(-2);
  const day = (at(today).getDay() + 6) % 7;
  return (
    <IndicatorRow
      to="/progress/effort"
      name={t('progress.effort')}
      note={
        !now
          ? t('progress.noEffort')
          : before
            ? `${t('progress.thisWeek')} · ${t('progress.lastWeekScore', { score: before.score })}`
            : t('progress.thisWeek')
      }
      value={now?.score ?? '–'}
      change={
        now?.range
          ? `${t(`progress.effortStatus.${now.status}`)} · ${now.range.lo}–${now.range.hi}`
          : undefined
      }
      values={now ? cumulative(days.thisWeek, day) : []}
      label={`${t('progress.effort')}: ${now?.score ?? 0}`}
    />
  );
}

export function EffortPage() {
  const { weeks, isPending } = useEffortWeeks(WEEKS);
  // The weeks' activities at once: the week under the pointer reads its own from them.
  const calendar = useCalendarDays(
    weeks[0]?.monday ?? isoDay(new Date()),
    addDays(weeks.at(-1)?.monday ?? isoDay(new Date()), 7),
  );
  const [picked, setPicked] = useState<number | null>(null);
  // The last week the chart shows (none: the latest). Only the arrows move it.
  const [end, setEnd] = useState<number | null>(null);
  // Where the weeks stand: the week picked and the chart's window around it.
  const count = weeks.length;
  const index = Math.min(picked ?? count - 1, count - 1);
  const last = Math.min(end ?? count - 1, count - 1);
  const first = Math.max(0, last - WINDOW + 1);
  /** The arrows: the week before or after, the chart following when it leaves it. */
  const go = (to: number) => {
    const next = Math.max(0, Math.min(count - 1, to));
    if (next === index) return;
    setPicked(next);
    if (next < first) setEnd(next + WINDOW - 1);
    else if (next > last) setEnd(next);
  };
  // The keyboard's left and right arrows do what the card's arrows do.
  const keyStep = useRef(go);
  useEffect(() => {
    keyStep.current = go;
  });
  useEffect(() => {
    const keys = (event: globalThis.KeyboardEvent) => {
      const by = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
      if (by == null || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest('input, textarea, select, [contenteditable="true"], [role="slider"]')) return;
      event.preventDefault();
      keyStep.current(index + by);
    };
    window.addEventListener('keydown', keys);
    return () => window.removeEventListener('keydown', keys);
  }, [index]);
  const body = () => {
    if (isPending)
      return (
        <Pulse className="fxeffort">
          <ChartSkeleton height={300} />
          <ChartSkeleton height={220} />
        </Pulse>
      );
    if (!weeks.length) return <p className="note">{t('progress.noEffort')}</p>;
    const week = weeks[index] as EffortWeek;
    return (
      <div className="ptwo fxeffort">
        <section className="fxweek" aria-labelledby="fx-week">
          <div className="pfig">
            <b className="hero num fxhuge">{week.score}</b>
            <h2 id="fx-week" className="fxstatus">
              {t(`progress.effortTitle.${week.status}`)}
            </h2>
            <InfoTip text={t('progress.effortInfo')} />
          </div>
          <p className="note fxtext">
            {t(`progress.effortText.${week.status}`)}
            {week.range && ` ${week.range.lo}–${week.range.hi}.`}
          </p>
          <DayBars monday={week.monday} calendar={calendar.days} />
        </section>
        <div className="fxweekside">
          <h2>{t('progress.last12Weeks')}</h2>
          <WeeksChart weeks={weeks} index={index} first={first} onPick={setPicked} />
          <WeekActivities monday={week.monday} calendar={calendar.days} />
        </div>
      </div>
    );
  };
  const week = weeks[index];
  return (
    <section className="page fxpage">
      <div className="titlebar">
        <h1>{t('progress.effort')}</h1>
        {week && (
          <div className="pactions fxweeknav">
            <button
              type="button"
              className="iconbtn"
              aria-label={t('progress.prevWeek')}
              title={t('progress.prevWeek')}
              disabled={index === 0}
              onClick={() => go(index - 1)}
            >
              <MaterialIcon name="chevron_left" />
            </button>
            <b className="num">
              {longDate(week.monday)} – {longDate(addDays(week.monday, 6))}
            </b>
            <button
              type="button"
              className="iconbtn"
              aria-label={t('progress.nextWeek')}
              title={t('progress.nextWeek')}
              disabled={index === weeks.length - 1}
              onClick={() => go(index + 1)}
            >
              <MaterialIcon name="chevron_right" />
            </button>
          </div>
        )}
      </div>
      {body()}
    </section>
  );
}

/** The week's days as bars of their effort, a dash on a day without any. */
function DayBars({ monday, calendar }: { monday: string; calendar: Map<string, CalendarActivities> }) {
  const days = weekDays(monday);
  const values = days.map((d) => (calendar.get(d) ?? []).reduce((s, a) => s + (a.load ?? 0), 0));
  const max = Math.max(1, ...values);
  return (
    <ul className="fxbars">
      {days.map((d, i) => {
        const v = values[i] ?? 0;
        return (
          <li key={d} title={`${longDate(d)}: ${Math.round(v)}`}>
            <small className="num" aria-hidden="true">
              {v ? Math.round(v) : ''}
            </small>
            <i style={{ height: v ? Math.max(4, (v / max) * 110) : 1 }} />
            <span aria-hidden="true">{dayLetter(d)}</span>
            <span className="visually-hidden">
              {longDate(d)}: {Math.round(v)}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

/** Twelve weeks from `first`: their ranges as a band, their scores as rings, the picked one filled. */
function WeeksChart({
  weeks,
  index,
  first,
  onPick,
}: {
  weeks: EffortWeek[];
  index: number;
  first: number;
  onPick: (i: number) => void;
}) {
  const theme = useResolvedTheme();
  const shown = useMemo(() => weeks.slice(first, first + WINDOW), [weeks, first]);
  const sel = index - first;
  const option = useMemo(() => {
    const c = palette(theme);
    const max = Math.max(1, ...shown.map((w) => Math.max(w.score, w.range?.hi ?? 0)));
    const labels = new Map(
      monthLabels(
        shown.map((w) => w.monday),
        locale,
      ).map((l) => [l.index, l.text]),
    );
    const band = { type: 'line', stack: 'band', symbol: 'none', silent: true, lineStyle: { opacity: 0 } };
    return {
      grid: { left: 8, right: 44, top: 14, bottom: 30 },
      xAxis: {
        type: 'category',
        data: shown.map((w) => w.monday),
        boundaryGap: false,
        axisLine: { show: false },
        axisTick: { show: false },
        splitLine: { show: false },
        axisLabel: {
          interval: 0,
          color: c.muted,
          fontSize: 12,
          formatter: (_: string, i: number) => labels.get(i) ?? '',
        },
      },
      yAxis: {
        type: 'value',
        position: 'right',
        min: 0,
        max,
        interval: max / 2,
        splitLine: { lineStyle: { color: c.line } },
        axisLabel: { color: c.muted, fontSize: 12, formatter: (v: number) => String(Math.round(v)) },
      },
      series: [
        { ...band, id: 'bandLo', data: shown.map((w) => w.range?.lo ?? '-') },
        {
          ...band,
          id: 'band',
          data: shown.map((w) => (w.range ? w.range.hi - w.range.lo : '-')),
          // The range as a neutral band.
          areaStyle: { color: c.surface2, opacity: 1 },
        },
        {
          id: 'scores',
          type: 'line',
          silent: true,
          data: shown.map((w) => w.score),
          symbol: 'none',
          lineStyle: { color: c.fg, width: 1.5 },
          markLine: {
            silent: true,
            symbol: 'none',
            label: { show: false },
            lineStyle: { color: c.line, type: 'solid', width: 1 },
            data: [{ xAxis: sel }],
          },
        },
        {
          id: 'picked',
          type: 'scatter',
          silent: true,
          data: [[sel, shown[sel]?.score ?? 0]],
          symbolSize: 8,
          itemStyle: { color: c.accent },
        },
      ],
    };
  }, [theme, shown, sel]);

  const pick = useRef({ onPick, first, count: shown.length });
  useEffect(() => {
    pick.current = { onPick, first, count: shown.length };
  });
  const ready = useCallback((instance: EChartsType) => {
    const move = (event: { offsetX: number; offsetY: number }) => {
      const value = instance.convertFromPixel({ gridIndex: 0 }, [event.offsetX, event.offsetY]);
      const i = Math.round(Array.isArray(value) ? (value[0] ?? 0) : value);
      const { onPick: to, first: from, count } = pick.current;
      if (Number.isFinite(i)) to(from + Math.max(0, Math.min(count - 1, i)));
    };
    instance.getZr().on('mousemove', move);
    instance.getZr().on('click', move);
    return () => {
      instance.getZr().off('mousemove', move);
      instance.getZr().off('click', move);
    };
  }, []);
  const week = weeks[index];
  return (
    <EChart
      option={option}
      theme={theme}
      height={220}
      onReady={ready}
      className="fxweeks"
      summary={
        week
          ? `${t('progress.effort')} ${week.score}${week.range ? `, ${week.range.lo}-${week.range.hi}` : ''}, ${longDate(week.monday)}`
          : t('progress.effort')
      }
    />
  );
}

/** The week's activities, newest last: what (its sport's dot), when, how long and its effort. */
function WeekActivities({ monday, calendar }: { monday: string; calendar: Map<string, CalendarActivities> }) {
  const activities = weekDays(monday).flatMap((d) => calendar.get(d) ?? []);
  if (!activities.length) return null;
  return (
    <section className="fxacts" aria-labelledby="fx-acts">
      <h2 id="fx-acts">{t('progress.weekActivities')}</h2>
      <div className="pscroll">
        <table>
          <thead>
            <tr>
              <th>{t('search.name')}</th>
              <th>{t('search.date')}</th>
              <th className="num">{t('progress.metric.time')}</th>
              <th className="num">{t('chart.effort')}</th>
            </tr>
          </thead>
          <tbody>
            {activities.map((a) => {
              const start = new Date(a.start);
              const sport = asSport(a.sport);
              return (
                <tr key={a.id}>
                  <td>
                    <i className="sdot" style={sportDot(sport)} aria-hidden="true" />
                    <Link to={`/activities/${a.id}`}>
                      <b>{a.name ?? t(`sport.${sport}`)}</b>
                    </Link>
                  </td>
                  <td>
                    {t('progress.activityWhen', {
                      date: start.toLocaleDateString(locale, { day: 'numeric', month: 'short' }),
                      time: start.toLocaleTimeString(locale, { hour: 'numeric', minute: '2-digit' }),
                    })}
                  </td>
                  <td className="num">{formatHoursMinutes(a.moving_s)}</td>
                  <td className="num">{Math.round(a.load ?? 0)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
