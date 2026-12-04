/**
 * Race predictions on Progress (as Strava's, as the app's): the card with the 5 km prediction and its
 * last month; the page with the four races today (their pace and how they changed in 30 days) or one
 * race over one, three or six months, its line being each week's prediction. The range is chosen at the
 * bottom, always in view.
 */
import {
  addDays,
  changeText,
  predictionLabelDays,
  PREDICTION_DAYS,
  PREDICTION_RANGES,
  racePace,
  RACES,
  raceTime,
  series,
  timeTicks,
  valueOn,
  type Point,
  type PredictionRange,
  type RaceKind,
} from '@zankup/core';
import { useMemo, useState } from 'react';

import { EChart } from '../../charts/EChart';
import { resample } from '../../charts/resample';
import { locale, t } from '../../i18n';
import { usePrefs } from '../../prefs';
import { ChartSkeleton, Pulse } from '../../Skeleton';
import { useResolvedTheme } from '../../theme';
import { at, palette, shortDate, usePredictions, useToday } from './data';
import { Change, IndicatorRow, IndicatorSkeleton } from '../rows';

/** How much a prediction changed: ▼ faster (good news), ▲ slower. */
function TimeChange({ seconds }: { seconds: number }) {
  if (!seconds) return <span className="pchange num">{t('progress.noChange')}</span>;
  return (
    <Change up={seconds > 0} good={seconds < 0}>
      {changeText(seconds)}
    </Change>
  );
}

export function PredictionsCard() {
  const today = useToday();
  const { byKind, isPending } = usePredictions();
  const history = byKind.get('race_5k');
  const line = useMemo(() => series(history ?? [], addDays(today, -30), today), [history, today]);
  const values = useMemo(() => line.map((p) => p.value), [line]);
  if (isPending) return <IndicatorSkeleton />;
  const now = valueOn(history ?? [], today);
  const before = line[0]?.value;
  const known = now != null && before != null;
  return (
    <IndicatorRow
      to="/progress/predictions"
      name={`${t('progress.predictions')} · ${t('progress.race.race_5k')}`}
      note={known ? t('progress.lastMonth') : t('progress.noPredictions')}
      value={now != null ? raceTime(now) : '–'}
      change={known ? <TimeChange seconds={now - before} /> : undefined}
      // Lower is better: drawn upside down, so a faster time goes up.
      values={values.map((v) => -v)}
      label={`${t('progress.predictions')}: ${t('progress.race.race_5k')} ${now != null ? raceTime(now) : '–'}`}
    />
  );
}

export function PredictionsPage() {
  const today = useToday();
  const imperial = usePrefs().units === 'imperial';
  const { byKind, isPending } = usePredictions();
  const [range, setRange] = useState<PredictionRange>('today');
  const [race, setRace] = useState<RaceKind>('race_5k');
  const unit = imperial ? '/mi' : '/km';
  const metres = (k: RaceKind) => RACES.find((r) => r.kind === k)?.metres ?? 5000;
  const any = RACES.some((r) => (byKind.get(r.kind) ?? []).length);

  const body = () => {
    if (isPending)
      return (
        <Pulse>
          <ChartSkeleton height={260} />
        </Pulse>
      );
    if (!any) return <p className="note">{t('progress.noPredictions')}</p>;
    if (range === 'today')
      return (
        <>
          <p className="note fxintro">{t('progress.predictionsIntro')}</p>
          <div className="pscroll">
            <table>
              <thead>
                <tr>
                  <th>{t('progress.predCol.race')}</th>
                  <th className="num">{t('progress.predCol.time')}</th>
                  <th className="num">{t('progress.pace')}</th>
                  <th className="num">{t('progress.predCol.change')}</th>
                </tr>
              </thead>
              <tbody>
                {RACES.map((r) => {
                  const history = byKind.get(r.kind) ?? [];
                  const now = valueOn(history, today);
                  const before = valueOn(history, addDays(today, -30));
                  return (
                    <tr key={r.kind}>
                      <td>
                        {/* A race opens its last month. */}
                        <button
                          type="button"
                          className="link fxrace"
                          aria-label={`${t(`progress.race.${r.kind}`)} ${now != null ? raceTime(now) : '–'}`}
                          onClick={() => {
                            setRace(r.kind);
                            setRange('1m');
                          }}
                        >
                          {t(`progress.race.${r.kind}`)}
                        </button>
                      </td>
                      <td className="num">
                        <b>{now != null ? raceTime(now) : '–'}</b>
                      </td>
                      <td className="num">
                        {now != null ? `${racePace(now, r.metres, imperial)} ${unit}` : '–'}
                      </td>
                      <td className="num">
                        {now != null && before != null ? <TimeChange seconds={now - before} /> : '–'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="pfoot">{t('progress.predictionsInfo')}</p>
        </>
      );
    const from = addDays(today, -PREDICTION_DAYS[range]);
    const history = byKind.get(race) ?? [];
    const points = series(history, from, today);
    const now = valueOn(history, today);
    return (
      <>
        <div className="seg fxraceseg" role="radiogroup" aria-label={t('progress.predictions')}>
          {RACES.map((r) => (
            <button
              key={r.kind}
              type="button"
              role="radio"
              aria-checked={r.kind === race}
              onClick={() => setRace(r.kind)}
            >
              {t(`progress.race.${r.kind}`)}
            </button>
          ))}
        </div>
        {now == null || !points[0] ? (
          <p className="note">{t('progress.noPredictions')}</p>
        ) : (
          <>
            <div className="plead">
              <div>
                <h2>{t('progress.currentPredictions')}</h2>
                <span className="pfig">
                  <b className="hero num">{raceTime(now)}</b>
                  <span className="note num">
                    {racePace(now, metres(race), imperial)} {unit}
                  </span>
                </span>
                <span className="note">
                  {shortDate(from, true)} - {t('progress.today')}
                </span>
              </div>
              <div className="pright">
                <TimeChange seconds={now - points[0].value} />
                <div className="note">{t(`progress.predLast.${range}`)}</div>
              </div>
            </div>
            <PredictionChart points={points} from={from} today={today} range={range} race={race} />
          </>
        )}
      </>
    );
  };

  return (
    <section className="page fxpage fxpredictions">
      <div className="titlebar">
        <h1>{t('progress.predictions')}</h1>
        <div className="seg" role="radiogroup" aria-label={t('progress.predictions')}>
          {PREDICTION_RANGES.map((r) => (
            <button key={r} type="button" role="radio" aria-checked={r === range} onClick={() => setRange(r)}>
              {t(`progress.predRange.${r}`)}
            </button>
          ))}
        </div>
      </div>
      {body()}
    </section>
  );
}

/**
 * A prediction over a range: faster is higher, a ring where it changed, today filled, times on the
 * right and dates under it; the pointer on a ring reads its day and time. Another race or range morphs
 * the line into place (see charts/resample).
 */
function PredictionChart({
  points,
  from,
  today,
  range,
  race,
}: {
  points: Point[];
  from: string;
  today: string;
  range: Exclude<PredictionRange, 'today'>;
  race: RaceKind;
}) {
  const theme = useResolvedTheme();
  const option = useMemo(() => {
    const c = palette(theme);
    const days: string[] = [];
    for (let d = from; d <= today; d = addDays(d, 1)) days.push(d);
    const byDay = new Map(points.map((p) => [p.day, p.value]));
    const values = points.map((p) => p.value);
    const ticks = timeTicks(Math.min(...values), Math.max(...values));
    const step = (ticks[1] ?? 0) - (ticks[0] ?? 0);
    const labels = new Map(
      predictionLabelDays(range, from, today).map((d) => [
        d,
        at(d)
          .toLocaleDateString(
            locale,
            range === '1m' ? { day: 'numeric', month: 'short' } : { month: 'short' },
          )
          .replace('.', '')
          .toUpperCase(),
      ]),
    );
    const last = days.length - 1;
    const now = points.at(-1)?.value ?? 0;
    return {
      animationDurationUpdate: 600,
      grid: { left: 8, right: 72, top: 16, bottom: 30 },
      tooltip: {
        trigger: 'item',
        formatter: (p: { data: [number, number] | number | null; seriesId: string }) => {
          const value = Array.isArray(p.data) ? p.data[1] : p.data;
          const day = Array.isArray(p.data) && p.seriesId !== 'today' ? days[p.data[0]] : today;
          if (value == null || !day) return '';
          return `${shortDate(day, true)}<br/><b>${raceTime(value)}</b>`;
        },
      },
      xAxis: {
        // The days by their place, so the line can be drawn between them (see charts/resample).
        type: 'value',
        min: 0,
        max: Math.max(1, last),
        axisLine: { show: false },
        axisTick: { show: false },
        splitLine: { show: false },
        axisLabel: {
          customValues: days.flatMap((d, i) => (labels.has(d) ? [i] : [])),
          formatter: (i: number) => labels.get(days[Math.round(i)] ?? '') ?? '',
          color: c.muted,
          fontSize: 12,
        },
      },
      yAxis: {
        type: 'value',
        position: 'right',
        inverse: true,
        min: ticks[0],
        max: ticks.at(-1),
        interval: step > 0 ? step : undefined,
        axisLabel: { color: c.muted, fontSize: 12, formatter: (v: number) => raceTime(v) },
        splitLine: { lineStyle: { color: c.line } },
      },
      series: [
        {
          // The line morphs from one range to another; the rings are drawn afresh.
          id: 'pred',
          name: t(`progress.race.${race}`),
          type: 'line',
          data: resample(
            days.map((d) => byDay.get(d) ?? null),
            { smooth: true },
          ),
          symbol: 'none',
          silent: true,
          lineStyle: { color: c.accent, width: 1.5 },
        },
        {
          // Where it changed: hidden until the pointer is on one, so it reads its day and time.
          id: `rings:${days.length}`,
          type: 'scatter',
          data: days.flatMap((d, i) => {
            const v = byDay.get(d);
            return v == null ? [] : [[i, v]];
          }),
          symbolSize: 8,
          itemStyle: { color: c.accent, opacity: 0 },
          emphasis: { itemStyle: { opacity: 1 } },
        },
        {
          id: 'today',
          type: 'scatter',
          data: [[last, now]],
          symbolSize: 7,
          itemStyle: { color: c.accent },
        },
      ],
    };
  }, [theme, points, from, today, range, race]);
  const now = points.at(-1);
  return (
    <EChart
      option={option}
      theme={theme}
      height={320}
      className="fxpredchart"
      summary={`${t(`progress.race.${race}`)}: ${points[0] ? raceTime(points[0].value) : ''} → ${now ? raceTime(now.value) : ''}`}
    />
  );
}
