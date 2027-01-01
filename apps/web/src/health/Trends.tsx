/**
 * Health's figures over the period: a line or bars each, against their own average. The pointer over
 * one, or the arrow keys on it, reads any of its days.
 */
import { formatHoursMinutes, SLEEP_LANES, type HealthDay, type MessageKey } from '@zankup/core';
import { useMemo, useState, type MouseEvent } from 'react';

import { locale, t } from '../i18n';
import { longDay, sourceName, sourcesOf } from './names';

type Kind = 'hrv' | 'pulse' | 'sleep' | 'steps' | 'readiness' | 'freshness';

type Metric = {
  kind: Kind;
  title: MessageKey;
  shape: 'line' | 'bars';
  of: (d: HealthDay) => number | null | undefined;
  /** As shown, already rounded by `of`. */
  write: (v: number) => string;
  from?: (d: HealthDay) => Parameters<typeof sourcesOf>[0] | null | undefined;
};

const whole = (v: number | null | undefined) => (v == null ? v : Math.round(v));
const signed = (v: number) => (v > 0 ? `+${v}` : String(v).replace('-', '−'));

const METRICS: Metric[] = [
  {
    kind: 'hrv',
    title: 'health.hrv',
    shape: 'line',
    of: (d) => whole(d.hrv?.value),
    write: (v) => `${v} ms`,
    from: (d) => d.hrv,
  },
  {
    kind: 'pulse',
    title: 'health.pulse',
    shape: 'line',
    of: (d) => whole(d.resting_hr?.value),
    write: (v) => t('today.bpm', { value: v }),
    from: (d) => d.resting_hr,
  },
  {
    kind: 'sleep',
    title: 'health.sleep',
    shape: 'bars',
    of: (d) => d.sleep?.asleep_s,
    write: formatHoursMinutes,
    from: (d) => d.sleep,
  },
  {
    kind: 'steps',
    title: 'health.steps',
    shape: 'bars',
    of: (d) => whole(d.steps?.value),
    write: (v) => v.toLocaleString(locale, { useGrouping: 'always' } as Intl.NumberFormatOptions),
    from: (d) => d.steps,
  },
  {
    kind: 'readiness',
    title: 'health.readiness',
    shape: 'line',
    of: (d) => d.readiness?.score,
    write: String,
  },
  { kind: 'freshness', title: 'today.freshness', shape: 'line', of: (d) => whole(d.tsb), write: signed },
];

/** `days`: every day of the period, those without data included. */
export function Trends({ days, today }: { days: HealthDay[]; today: string }) {
  return (
    <div className="trends">
      {METRICS.map((metric) => (
        <Trend key={metric.kind} metric={metric} days={days} today={today} />
      ))}
    </div>
  );
}

function Trend({ metric, days, today }: { metric: Metric; days: HealthDay[]; today: string }) {
  const points = useMemo(
    () =>
      days.flatMap((day, at) => {
        const value = metric.of(day);
        return value == null ? [] : [{ day, at, value }];
      }),
    [days, metric],
  );
  const [picked, setPicked] = useState<string | null>(null);
  const last = points.length - 1;
  const found = picked == null ? -1 : points.findIndex((p) => p.day.day === picked);
  const index = found < 0 ? last : found;
  const point = points[index];
  // Today's steps are still being walked: they do not lower the average.
  const counted = metric.kind === 'steps' ? points.filter((p) => p.day.day !== today) : points;
  const average = counted.length
    ? Math.round(counted.reduce((sum, p) => sum + p.value, 0) / counted.length)
    : null;

  if (!point || average == null)
    return (
      <section>
        <h2>{t(metric.title)}</h2>
        <p className="soft">{point ? metric.write(point.value) : t('health.empty')}</p>
      </section>
    );

  const values = [...points.map((p) => p.value), average];
  const top = values.reduce((a, b) => Math.max(a, b));
  const low = metric.shape === 'bars' ? 0 : values.reduce((a, b) => Math.min(a, b));
  /** Down from the top, in %; a line keeps clear of both edges. */
  const y = (v: number) => {
    const share = (v - low) / (top - low || 1);
    return metric.shape === 'bars' ? 100 - share * 100 : 92 - share * 84;
  };
  const span = Math.max(1, days.length - 1);
  const x = (at: number) => (metric.shape === 'bars' ? (at + 0.5) / days.length : at / span) * 100;
  const source = metric.from?.(point.day);
  const pick = (i: number) => setPicked(points[Math.max(0, Math.min(last, i))]?.day.day ?? null);
  const read = (event: MouseEvent<HTMLElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    if (!box.width) return;
    const share = ((event.clientX - box.left) / box.width) * 100;
    let near = 0;
    points.forEach((p, i) => {
      if (Math.abs(x(p.at) - share) < Math.abs(x(points[near]?.at ?? 0) - share)) near = i;
    });
    pick(near);
  };
  const night = metric.kind === 'sleep' && index !== last;
  const when = point.day.day === today ? t('home.today') : longDay(point.day.day);
  return (
    <section>
      <div className="trendhead">
        <h2>{t(metric.title)}</h2>
        <span>{when}</span>
        <b>{metric.write(point.value)}</b>
      </div>
      <div
        className="trendplot"
        onPointerMove={read}
        // A tap moves nothing.
        onClick={read}
        onPointerLeave={(event) => {
          // A finger leaves as it lifts: what it picked stays to be read.
          if (event.pointerType !== 'touch') setPicked(null);
        }}
      >
        <svg
          className={days.length > 100 ? 'fine' : undefined}
          viewBox="0 0 1000 100"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          {metric.shape === 'line' ? (
            <polyline points={points.map((p) => `${x(p.at) * 10},${y(p.value)}`).join(' ')} />
          ) : (
            points.map((p, i) => {
              const slot = 1000 / days.length;
              return (
                <rect
                  key={p.day.day}
                  className={i === index ? 'on' : undefined}
                  x={p.at * slot + slot * 0.08}
                  width={slot * 0.84}
                  y={y(p.value)}
                  height={100 - y(p.value)}
                />
              );
            })
          )}
        </svg>
        <span className="mean" style={{ top: `${y(average)}%` }} />
        {metric.shape === 'line' && (
          <i className="dot" style={{ left: `${x(point.at)}%`, top: `${y(point.value)}%` }} />
        )}
        {last > 0 && (
          <input
            type="range"
            min={0}
            max={last}
            value={index}
            aria-label={`${t(metric.title)}, ${t('form.day')}`}
            aria-valuetext={`${when}: ${metric.write(point.value)}`}
            onChange={(event) => pick(Number(event.target.value))}
            onBlur={() => setPicked(null)}
          />
        )}
      </div>
      <p className="soft trendnote">
        <span>
          {night ? nightNote(point.day) : note(metric, point.value, average, point.day.day === today)}
        </span>
        {source && !night && (
          <small title={sourcesOf(source)}>
            <span aria-hidden="true">{sourceName(source.source)}</span>
            <span className="vh">{sourcesOf(source)}</span>
          </small>
        )}
      </p>
    </section>
  );
}

function note(metric: Metric, value: number, average: number, isToday: boolean) {
  const diff = value - average;
  const mean = metric.write(average);
  // Hours, steps under way and signed figures read better as the average alone.
  if (metric.shape === 'bars' || metric.kind === 'freshness') return t('health.mean', { mean });
  if (diff === 0) return t(isToday ? 'health.atMean' : 'health.mean', { mean });
  return t(diff > 0 ? 'health.aboveMean' : 'health.belowMean', { diff: Math.abs(diff), mean });
}

/** A night picked: its score and its stages, deepest first. */
function nightNote({ sleep }: HealthDay) {
  if (!sleep) return null;
  const stages = [...SLEEP_LANES].reverse().flatMap((lane) => {
    const seconds = sleep[`${lane}_s`];
    return seconds == null ? [] : [`${t(`health.stage.${lane}`)} ${formatHoursMinutes(seconds)}`];
  });
  return [sleep.score != null ? t('health.scoreOf', { score: sleep.score }) : null, stages.join(', ')]
    .filter(Boolean)
    .join(' ');
}
