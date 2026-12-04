/**
 * Monthly activities (OS-1005), as the app's and Strava's: this month's moving time adding up day by
 * day (in the accent) over last month's (muted), on Progress's row and, for all sports and each one, on its own page. Hovering
 * a day reads both months' totals up to it (the phone's tap).
 */
import { formatDate, hoursMinutes, months, monthSports, type Month, type MonthFigures } from '@zankup/core';
import { useMemo } from 'react';

import { EChart } from '../../charts/EChart';
import { locale, t } from '../../i18n';
import { ChartSkeleton, Pulse } from '../../Skeleton';
import { useResolvedTheme } from '../../theme';
import { IndicatorRow, IndicatorSkeleton } from '../rows';
import { sportDot } from '../volume/format';
import { asSport, monthName, palette, useFormat, useMonths } from './data';
import '../more.css';

/**
 * The two lines: last month in grey and this month in the accent up to today, ending in a dot. With
 * `label` (the page), the days along the bottom and a dashed line at last month's total, with its name
 * and time.
 */
function MonthChart({
  current,
  previous,
  height,
  label = false,
}: {
  current: Month;
  previous: Month;
  height: number;
  label?: boolean;
}) {
  const theme = useResolvedTheme();
  const option = useMemo(() => {
    const c = palette(theme);
    const slots = Math.max(current.days, previous.days);
    const last = current.cumulative.length - 1;
    const width = 1.5;
    const day = (m: Month, i: number) =>
      formatDate(new Date(m.start.getFullYear(), m.start.getMonth(), i + 1), locale, {
        day: 'numeric',
        month: 'short',
      });
    const reading = (m: Month, i: number) =>
      i < m.cumulative.length && i < m.days
        ? `${day(m, i)}: <b>${hoursMinutes(m.cumulative[i] ?? 0)}</b>`
        : '';
    return {
      grid: label
        ? { left: 12, right: 16, top: 34, bottom: 26 }
        : { left: 6, right: 14, top: 14, bottom: 10 },
      tooltip: {
        trigger: 'axis',
        confine: true,
        axisPointer: { type: 'line', lineStyle: { color: c.line } },
        formatter: (params: { dataIndex: number }[]) => {
          const i = params[0]?.dataIndex ?? 0;
          return [reading(current, i), reading(previous, i)].filter(Boolean).join('<br>');
        },
      },
      xAxis: {
        type: 'category',
        boundaryGap: false,
        data: Array.from({ length: slots }, (_, i) => String(i + 1)),
        show: label,
        axisTick: { show: false },
        axisLine: { lineStyle: { color: c.line } },
        axisLabel: { color: c.muted, fontSize: 12, hideOverlap: true },
      },
      yAxis: {
        type: 'value',
        show: false,
        min: 0,
        max: Math.max(previous.totals.time, current.totals.time, 1),
      },
      series: [
        {
          name: monthName(previous),
          type: 'line',
          symbol: 'none',
          data: previous.cumulative,
          lineStyle: { color: c.muted, width },
          itemStyle: { color: c.muted },
          ...(label && {
            markLine: {
              silent: true,
              symbol: 'none',
              lineStyle: { color: c.line, type: 'solid', width: 1 },
              label: {
                position: 'insideStartTop',
                color: c.muted,
                fontSize: 12,
                formatter: `${monthName(previous)} · ${hoursMinutes(previous.totals.time)}`,
              },
              data: [{ yAxis: previous.totals.time }],
            },
          }),
        },
        {
          name: monthName(current),
          type: 'line',
          symbol: 'none',
          data: current.cumulative,
          lineStyle: { color: c.accent, width, join: 'round' },
          itemStyle: { color: c.accent },
          z: 3,
        },
        // Today: a dot at the end of this month's line.
        ...(last >= 0
          ? [
              {
                type: 'scatter',
                silent: true,
                tooltip: { show: false },
                data: [[last, current.cumulative[last]]],
                symbolSize: 7,
                itemStyle: { color: c.accent },
                z: 5,
              },
            ]
          : []),
      ],
    };
  }, [current, previous, label, theme]);
  return (
    <EChart
      option={option}
      theme={theme}
      height={height}
      className="monthchart"
      summary={`${monthName(current)}: ${hoursMinutes(current.totals.time)} · ${monthName(previous)}: ${hoursMinutes(previous.totals.time)}`}
    />
  );
}

/** Progress's row: this month's time, last month's, and this month's line. */
export function MonthlyCard() {
  const { calendar, today, pending } = useMonths();
  if (pending || !calendar) return <IndicatorSkeleton />;
  const { current, previous } = months(calendar, today);
  return (
    <IndicatorRow
      to="/progress/monthly"
      name={t('monthly.title')}
      note={t('monthly.thisMonth')}
      value={hoursMinutes(current.totals.time)}
      change={t('monthly.lastMonth', { value: hoursMinutes(previous.totals.time) })}
      values={current.cumulative}
      label={`${t('monthly.title')}: ${hoursMinutes(current.totals.time)}`}
    />
  );
}

/** A month's figures; a sport with nothing this month shows only its count, as Strava's. */
function Figures({
  totals,
  count,
  skipTime = false,
}: {
  totals: MonthFigures;
  count: boolean;
  /** Left out when the time is the hero figure above. */
  skipTime?: boolean;
}) {
  const format = useFormat();
  const figures: [string, string][] = totals.count
    ? [
        ...(skipTime ? [] : ([[t('monthly.time'), hoursMinutes(totals.time)]] as [string, string][])),
        ...(totals.distance > 0
          ? ([
              [t('monthly.distance'), format.distance(totals.distance)],
              [t('monthly.ascent'), format.elevation(totals.ascent)],
            ] as [string, string][])
          : []),
        ...(count ? ([[t('monthly.count'), String(totals.count)]] as [string, string][]) : []),
      ]
    : [[t('monthly.count'), '0']];
  return (
    <dl className="pfigs monthfigures">
      {figures.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd className="num">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** This month against the last for all sports, then for each sport done in either. */
export function MonthlyPage() {
  const { calendar, today } = useMonths();
  const all = calendar ? months(calendar, today) : null;
  const sections = calendar
    ? monthSports(calendar).map((sport) => ({ sport, ...months(calendar, today, sport) }))
    : [];
  return (
    <section className="page monthly">
      <div className="titlebar">
        <h1>{t('monthly.title')}</h1>
      </div>
      {!all ? (
        <Pulse>
          <ChartSkeleton height={260} />
        </Pulse>
      ) : (
        <>
          <section className="monthmain" aria-labelledby="m-all">
            <div className="plead">
              <div>
                <h2 id="m-all">{t('monthly.activities', { count: all.current.totals.count })}</h2>
                <b className="hero num">{hoursMinutes(all.current.totals.time)}</b>
                <span className="note">
                  {t('monthly.lastMonth', { value: hoursMinutes(all.previous.totals.time) })}
                </span>
              </div>
              <Figures totals={all.current.totals} count={false} skipTime />
            </div>
            <MonthChart {...all} height={260} label />
          </section>
          <div className="monthsports">
            {sections.map((s) => (
              <section key={s.sport} className="monthsport" aria-labelledby={`m-${s.sport}`}>
                <h2 id={`m-${s.sport}`} className="monthsporthead">
                  <i className="sdot" style={sportDot(s.sport)} aria-hidden="true" />
                  {t(`sport.${asSport(s.sport)}`)}
                </h2>
                <Figures totals={s.current.totals} count />
                <MonthChart current={s.current} previous={s.previous} height={160} label />
              </section>
            ))}
          </div>
        </>
      )}
    </section>
  );
}
