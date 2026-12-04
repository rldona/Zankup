import { commonTokens, themes, type HealthDay, type ThemeName } from '@zankup/core';
import { useMemo } from 'react';

import { EChart } from '../charts/EChart';
import { locale, t } from '../i18n';

type Palette = ReturnType<typeof palette>;

const palette = (theme: ThemeName) => ({ ...commonTokens, ...themes[theme] });
const hours = (s: number | null | undefined) => (s ? +(s / 3600).toFixed(2) : null);
const label = (day: string) => day.slice(5);

/** `colour` laid over `base` at `share` (0 to 1), for the steps of one hue on a canvas. */
function shade(colour: string, base: string, share: number) {
  const rgb = (hex: string) => {
    const h = hex.replace('#', '');
    const full = h.length === 3 ? [...h].map((x) => x + x).join('') : h.slice(0, 6);
    return [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16));
  };
  const [a, b] = [rgb(colour), rgb(base)];
  if (a.some(Number.isNaN) || b.some(Number.isNaN)) return colour;
  return `rgb(${a.map((v, i) => Math.round(v * share + (b[i] ?? 0) * (1 - share))).join(',')})`;
}

/** The sleep stages in the one hue of deep sleep, lighter the shallower: deep, light, REM, awake. */
const stageShares = { deep: 1, light: 0.75, rem: 0.5, awake: 0.25 } as const;

type Panel = {
  name: string;
  height: number;
  series: Record<string, unknown>[];
  y?: Record<string, unknown>;
};

const TITLE = 18;
const GAP = 14;
const BOTTOM = 24;

/**
 * Small charts stacked on one x axis (docs/web-redesign.md: no dual axes), each with its name above
 * it, its scale on the right and the dates only under the last; one pointer runs through all of them.
 */
function stacked(days: HealthDay[], panels: Panel[], c: Palette) {
  const tops: number[] = [];
  let y = 0;
  for (const p of panels) {
    tops.push(y + TITLE);
    y += TITLE + p.height + GAP;
  }
  const last = panels.length - 1;
  const data = days.map((d) => label(d.day));
  return {
    option: {
      animationDurationUpdate: 400,
      axisPointer: { link: [{ xAxisIndex: 'all' }] },
      tooltip: { trigger: 'axis' },
      title: panels.map((p, i) => ({
        text: p.name,
        left: 0,
        top: (tops[i] ?? 0) - TITLE,
        textStyle: { fontSize: 12, fontWeight: 400, color: c.muted },
      })),
      grid: panels.map((p, i) => ({ left: 0, right: 44, top: tops[i], height: p.height })),
      xAxis: panels.map((_, i) => ({
        type: 'category',
        gridIndex: i,
        data,
        axisLine: { show: i === last, lineStyle: { color: c.line } },
        axisLabel: { show: i === last, hideOverlap: true },
      })),
      yAxis: panels.map((p, i) => ({
        type: 'value',
        gridIndex: i,
        position: 'right',
        splitNumber: 2,
        ...p.y,
      })),
      series: panels.flatMap((p, i) => p.series.map((s) => ({ ...s, xAxisIndex: i, yAxisIndex: i }))),
    },
    height: y - GAP + BOTTOM,
  };
}

const line = (name: string, colour: string, data: (number | null)[]) => ({
  name,
  type: 'line',
  connectNulls: true,
  symbol: 'none',
  data,
  lineStyle: { color: colour, width: 1.5 },
  itemStyle: { color: colour },
});

/** Nights as stacked bars (the stages in one hue), the sleep score under them. */
export function SleepChart({ days, theme }: { days: HealthDay[]; theme: ThemeName }) {
  const c = palette(theme);
  const { option, height } = useMemo(() => {
    const staged = (d: HealthDay) => d.sleep?.deep_s != null;
    const stack = (name: string, share: number, pick: (d: HealthDay) => number | null) => ({
      name,
      type: 'bar',
      stack: 'sleep',
      data: days.map(pick),
      itemStyle: { color: shade(c.sleepDeep, c.surface, share) },
      barMaxWidth: 12,
    });
    return stacked(
      days,
      [
        {
          name: t('health.asleep'),
          height: 64,
          y: { max: (v: { max: number }) => Math.max(9, Math.ceil(v.max)), name: '' },
          series: [
            stack(t('health.stage.deep'), stageShares.deep, (d) => hours(d.sleep?.deep_s)),
            stack(t('health.stage.light'), stageShares.light, (d) =>
              staged(d) ? hours(d.sleep?.light_s) : hours(d.sleep?.asleep_s),
            ),
            stack(t('health.stage.rem'), stageShares.rem, (d) => hours(d.sleep?.rem_s)),
            stack(t('health.stage.awake'), stageShares.awake, (d) => hours(d.sleep?.awake_s)),
          ],
        },
        {
          name: t('health.score'),
          height: 40,
          y: { min: 0, max: 100 },
          series: [
            line(
              t('health.score'),
              c.fg,
              days.map((d) => d.sleep?.score ?? null),
            ),
          ],
        },
      ],
      c,
    );
  }, [days, c]);
  const last = days.filter((d) => d.sleep).at(-1)?.sleep;
  return (
    <EChart
      option={option}
      theme={theme}
      height={height}
      summary={
        last
          ? t('health.sleepSummary', {
              hours: (hours(last.asleep_s) ?? 0).toLocaleString(locale, { maximumFractionDigits: 1 }),
              score: last.score ?? '–',
            })
          : t('health.empty')
      }
    />
  );
}

/** HRV, and resting heart rate under it. */
export function HeartChart({ days, theme }: { days: HealthDay[]; theme: ThemeName }) {
  const c = palette(theme);
  const { option, height } = useMemo(
    () =>
      stacked(
        days,
        [
          {
            name: `${t('health.hrv')} (ms)`,
            height: 52,
            y: { scale: true },
            series: [
              line(
                t('health.hrv'),
                c.fg,
                days.map((d) => (d.hrv ? Math.round(d.hrv.value) : null)),
              ),
            ],
          },
          {
            name: `${t('health.restingHr')} (bpm)`,
            height: 52,
            y: { scale: true },
            series: [
              line(
                t('health.restingHr'),
                c.fg,
                days.map((d) => (d.resting_hr ? Math.round(d.resting_hr.value) : null)),
              ),
            ],
          },
        ],
        c,
      ),
    [days, c],
  );
  const last = days.at(-1);
  return (
    <EChart
      option={option}
      theme={theme}
      height={height}
      summary={
        last
          ? `${t('health.hrv')} ${last.hrv?.value.toFixed(0) ?? '–'} ms, ${t('health.restingHr')} ${last.resting_hr?.value.toFixed(0) ?? '–'} bpm`
          : t('health.empty')
      }
    />
  );
}

/** Readiness as a line in the accent, the form (TSB) from training under it as neutral bars. */
export function ReadinessChart({ days, theme }: { days: HealthDay[]; theme: ThemeName }) {
  const c = palette(theme);
  const { option, height } = useMemo(
    () =>
      stacked(
        days,
        [
          {
            name: t('health.readiness'),
            height: 52,
            y: { min: 0, max: 100 },
            series: [
              line(
                t('health.readiness'),
                c.accent,
                days.map((d) => d.readiness?.score ?? null),
              ),
            ],
          },
          {
            name: t('stats.tsb'),
            height: 44,
            series: [
              {
                name: t('stats.tsb'),
                type: 'bar',
                data: days.map((d) => (d.tsb == null ? null : +d.tsb.toFixed(1))),
                itemStyle: { color: c.muted },
                barMaxWidth: 12,
              },
            ],
          },
        ],
        c,
      ),
    [days, c],
  );
  const last = days.at(-1);
  return (
    <EChart
      option={option}
      theme={theme}
      height={height}
      summary={last?.readiness ? `${t('health.readiness')} ${last.readiness.score}` : t('health.noReadiness')}
    />
  );
}
