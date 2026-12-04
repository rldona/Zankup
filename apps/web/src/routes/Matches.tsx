/**
 * The efforts on the same route as an activity (OS-1006, as the app's "Matched activities"): a neutral
 * line of their pace or speed over time, the one opened marked in the accent, and a table by year (date,
 * pace or speed, time and relative effort), each opening its activity. Hovering a point reads it; a
 * click opens it.
 */
import { activityQuery, commonTokens, themes, usesPace } from '@zankup/core';
import { useQuery } from '@tanstack/react-query';
import type { EChartsType } from 'echarts/core';
import { Fragment, useCallback, useMemo } from 'react';
import { Link, useNavigate, useParams } from 'react-router';

import { api } from '../api';
import { EChart } from '../charts/EChart';
import { clock, speedText, useActivityContext } from '../detail/activityContext';
import { locale, t } from '../i18n';
import { usePrefs } from '../prefs';
import { ChartSkeleton, Pulse } from '../Skeleton';
import { asSport } from '../progress/more/data';
import { useResolvedTheme } from '../theme';
import { ActivityCrumb } from '../detail/ActivityCrumb';
import '../detail/activity.css';

const longDay = (day: string, year = false) =>
  new Date(`${day}T12:00:00`).toLocaleDateString(locale, {
    day: 'numeric',
    month: 'long',
    ...(year ? { year: 'numeric' } : {}),
  });

export function Matches() {
  const id = Number(useParams().id);
  const valid = Number.isInteger(id) && id > 0;
  const activity = useQuery({ ...activityQuery(api, id), enabled: valid }).data;
  const context = useActivityContext(id, valid);
  const imperial = usePrefs().units === 'imperial';
  const theme = useResolvedTheme();
  const navigate = useNavigate();
  const pace = activity ? usesPace(asSport(activity.sport)) : false;
  const matches = useMemo(() => context?.matches ?? [], [context]);
  const years = [...new Set(matches.map((m) => m.day.slice(0, 4)))].sort().reverse();

  const option = useMemo(() => {
    const c = { ...commonTokens, ...themes[theme] };
    return {
      grid: { left: 64, right: 20, top: 16, bottom: 28 },
      tooltip: {
        trigger: 'item',
        confine: true,
        backgroundColor: c.surface,
        borderColor: c.line,
        borderRadius: 4,
        textStyle: { color: c.fg },
        formatter: (p: { dataIndex: number }) => {
          const m = matches[p.dataIndex];
          return m
            ? `<b>${speedText(m.speed_mps, pace, imperial)}</b><br/><span style="opacity:.7">${longDay(m.day, true)} · ${clock(m.moving_s)}</span>`
            : '';
        },
      },
      xAxis: {
        type: 'category',
        boundaryGap: false,
        data: matches.map((m) => m.day),
        axisLabel: {
          hideOverlap: true,
          formatter: (day: string) =>
            new Date(`${day}T12:00:00`).toLocaleDateString(locale, { month: 'short', year: '2-digit' }),
        },
      },
      // Faster is higher, for a pace too.
      yAxis: {
        type: 'value',
        scale: true,
        splitNumber: 3,
        axisLabel: { formatter: (v: number) => speedText(v, pace, imperial).split(' ')[0] },
        splitLine: { lineStyle: { color: c.line } },
      },
      series: [
        {
          id: 'matches',
          type: 'line',
          // Only the one opened is marked; the others show as the pointer reaches them.
          data: matches.map((m) => ({
            value: m.speed_mps ?? null,
            symbol: m.this ? 'circle' : 'none',
            symbolSize: 8,
            itemStyle: { color: c.accent },
          })),
          lineStyle: { color: c.fg, width: 1.5 },
          emphasis: { itemStyle: { color: c.fg } },
          symbol: 'circle',
          showAllSymbol: true,
        },
      ],
    };
  }, [matches, theme, pace, imperial]);

  const ready = useCallback(
    (chart: EChartsType) => {
      const open = (p: { dataIndex: number }) => {
        const m = matches[p.dataIndex];
        if (m && !m.this) void navigate(`/activities/${m.activity_id}`);
      };
      chart.on('click', open as never);
      return () => chart.off('click', open as never);
    },
    [matches, navigate],
  );

  const title = t(pace ? 'detail.matchingRuns' : 'detail.matching');
  return (
    <>
      <ActivityCrumb id={id} activity={activity} />
      <section className="page matchespage">
        <div className="titlebar">
          <h1>{title}</h1>
        </div>
        {!context ? (
          <Pulse>
            <ChartSkeleton height={240} />
          </Pulse>
        ) : (
          <EChart
            option={option}
            theme={theme}
            height={240}
            onReady={ready}
            summary={`${title}: ${matches.map((m) => `${longDay(m.day, true)} ${speedText(m.speed_mps, pace, imperial)}`).join(', ')}`}
          />
        )}
        {years.length > 0 && (
          <div className="scroll matchtable" tabIndex={0} role="region" aria-label={title}>
            <table className="num">
              <thead>
                <tr>
                  <th scope="col">{t('search.date')}</th>
                  <th scope="col" className="num">
                    {t(pace ? 'feed.stat.pace' : 'feed.stat.speed')}
                  </th>
                  <th scope="col" className="num">
                    {t('feed.stat.time')}
                  </th>
                  <th scope="col" className="num">
                    {t('detail.effort')}
                  </th>
                </tr>
              </thead>
              <tbody>
                {years.map((year) => {
                  const rows = matches.filter((m) => m.day.startsWith(year)).reverse();
                  return (
                    <Fragment key={year}>
                      <tr className="agroup">
                        <td colSpan={4}>
                          <h2>
                            {year} <span className="note num">{rows.length}</span>
                          </h2>
                        </td>
                      </tr>
                      {rows.map((m) => (
                        <tr key={m.activity_id} className={m.this ? 'on' : undefined}>
                          <td>
                            {m.this ? (
                              <b aria-current="page">
                                {longDay(m.day)}
                                <span className="note">
                                  {' '}
                                  · {t(pace ? 'detail.thisRun' : 'detail.thisActivity')}
                                </span>
                              </b>
                            ) : (
                              <Link to={`/activities/${m.activity_id}`}>{longDay(m.day)}</Link>
                            )}
                          </td>
                          <td className="num">{speedText(m.speed_mps, pace, imperial)}</td>
                          <td className="num">{clock(m.moving_s)}</td>
                          <td className="num">{m.relative_effort ? Math.round(m.relative_effort) : '—'}</td>
                        </tr>
                      ))}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
