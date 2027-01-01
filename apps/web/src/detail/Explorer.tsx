/**
 * Going along an activity: its route on the map and its profile beside it, sharing the position. The
 * metric chosen draws the profile and colours the route; the slider, the replay and the pointer over the
 * profile move both. A stretch picked here is shaded on every chart.
 */
import {
  availableMetrics,
  chartValue,
  metricValues,
  nearestIndex,
  quantile,
  RAMP,
  rangeOf,
  sampleIndices,
  themes,
  trackPoints,
  xAxis,
  type ActivityChart,
  type Metric,
  type Series,
  type Sport,
  formatDuration,
} from '@zankup/core';
import { useMemo, useRef, useState, type PointerEvent, type ReactNode } from 'react';

import { locale, t } from '../i18n';
import { MaterialIcon } from '../MaterialIcon';
import type { Format } from '../progress/more/data';
import { useResolvedTheme } from '../theme';
import { useCursor, type CursorStore } from './cursorStore';
import { SPEEDS, useReplay, type Replay } from './replay';
import { RouteMap } from './RouteMap';

type Section = [number, number];

const METRICS: Metric[] = ['speed', 'hr', 'power', 'alt'];
const chartOf = (charts: ActivityChart[], metric: Metric) =>
  charts.find((c) => c.key === metric || (metric === 'speed' && c.key === 'pace'));

export function Explorer({
  series,
  charts,
  sport,
  format,
  cursor,
  section,
  onSection,
  cover,
  children,
}: {
  series: Series;
  charts: ActivityChart[];
  sport: Sport;
  format: Format;
  cursor: CursorStore;
  section: Section | null;
  onSection: (section: Section | null) => void;
  /** What takes the map's place without a route: a strength workout's muscles. */
  cover: ReactNode;
  /** Under the profile: the picked section's figures. */
  children: ReactNode;
}) {
  const theme = useResolvedTheme();
  const replay = useReplay(series, cursor);
  const hasMap = useMemo(() => trackPoints(series).length > 1, [series]);
  const colourable = useMemo(() => availableMetrics(series), [series]);
  const options = METRICS.filter((m) => chartOf(charts, m));
  const [chosen, setChosen] = useState<Metric | null>(null);
  const metric = chosen && options.includes(chosen) ? chosen : options[0];
  const chart = metric && chartOf(charts, metric);
  // Where the section being picked starts; null when none is.
  const [from, setFrom] = useState<number | null>(null);

  const finish = (start: number) => {
    const end = cursor.get() ?? start;
    if (end === start) return;
    onSection([Math.min(start, end), Math.max(start, end)]);
    setFrom(null);
  };

  return (
    <div className="aexplore">
      {hasMap ? (
        <section className="mapblock" aria-label={t('activity.route')}>
          <RouteMap
            series={series}
            metric={metric && colourable.includes(metric) ? metric : null}
            theme={theme}
            cursor={cursor}
            section={section}
            colour={themes[theme][sport]}
          />
        </section>
      ) : (
        cover
      )}
      {metric && chart && (
        <section className="aprofile" aria-label={t('activity.profile')}>
          {options.length > 1 && (
            <div className="asegment" role="group" aria-label={t('activity.colourBy')}>
              {options.map((m) => (
                <button key={m} type="button" aria-pressed={m === metric} onClick={() => setChosen(m)}>
                  {chartOf(charts, m)?.label}
                </button>
              ))}
            </div>
          )}
          <Reading
            series={series}
            charts={charts}
            chart={chart}
            options={options}
            format={format}
            cursor={cursor}
          />
          <Profile
            series={series}
            chart={chart}
            cursor={cursor}
            section={section}
            from={from}
            onStart={setFrom}
            onEnd={finish}
          />
          {replay.usable && <ReplayBar replay={replay} />}
          {hasMap && <Legend series={series} metric={metric} chart={chart} format={format} />}
          <div className="apick">
            {from == null ? (
              <button
                type="button"
                onClick={() => {
                  onSection(null);
                  setFrom(cursor.get() ?? 0);
                }}
              >
                <MaterialIcon name="flag" />
                {t('activity.pickSection')}
              </button>
            ) : (
              <>
                <button type="button" onClick={() => finish(from)}>
                  <MaterialIcon name="flag" />
                  {t('activity.pickEnd')}
                </button>
                <button type="button" className="plain" onClick={() => setFrom(null)}>
                  {t('common.cancel')}
                </button>
                <p role="status">{t('activity.pickHint')}</p>
              </>
            )}
          </div>
          {children}
        </section>
      )}
    </div>
  );
}

/** What each metric reads at the position; before there is one, the chosen metric's own figures. */
function Reading({
  series,
  charts,
  chart,
  options,
  format,
  cursor,
}: {
  series: Series;
  charts: ActivityChart[];
  chart: ActivityChart;
  options: Metric[];
  format: Format;
  cursor: CursorStore;
}) {
  const index = useCursor(cursor);
  const dist = index == null ? null : series.dist?.[index];
  const figures: [string, string][] =
    index == null
      ? chart.footer.slice(0, 4)
      : [
          dist != null
            ? [t('feed.stat.distance'), format.distance(dist)]
            : [t('feed.stat.time'), formatDuration(series.t[index] ?? 0)],
          ...options.slice(0, 4).map((m): [string, string] => {
            const c = chartOf(charts, m);
            const value = c?.values[index];
            return [c?.label ?? '', c && value != null ? chartValue(c, value, locale) : '–'];
          }),
        ];
  return (
    <dl className="areading num">
      {figures.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** How far the pointer goes, in px, before a press is a drag. */
const DRAG = 6;

/** Enough points for the widest screen; more would not show. */
const POINTS = 500;

function Profile({
  series,
  chart,
  cursor,
  section,
  from,
  onStart,
  onEnd,
}: {
  series: Series;
  chart: ActivityChart;
  cursor: CursorStore;
  section: Section | null;
  from: number | null;
  onStart: (index: number) => void;
  onEnd: (from: number) => void;
}) {
  const xs = useMemo(() => xAxis(series).values, [series]);
  const total = xs.at(-1) || 1;
  const at = (index: number) => ((xs[index] ?? 0) / total) * 100;
  const { line, area } = useMemo(() => shape(chart, xs), [chart, xs]);
  // Where the profile was pressed while picking a section, and whether it has been dragged since.
  const press = useRef<{ index: number; x: number; dragged: boolean } | null>(null);
  const indexAt = (event: PointerEvent<HTMLElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const share = box.width ? Math.min(1, Math.max(0, (event.clientX - box.left) / box.width)) : 0;
    return nearestIndex(xs, share * total);
  };
  return (
    <div
      className={`aplot${from == null ? '' : ' picking'}`}
      onPointerDown={(event) => {
        const index = indexAt(event);
        cursor.set(index);
        if (from == null) return;
        // The drag goes on outside the profile until the pointer is released.
        event.currentTarget.setPointerCapture?.(event.pointerId);
        press.current = { index, x: event.clientX, dragged: false };
      }}
      onPointerMove={(event) => {
        cursor.set(indexAt(event));
        const pressed = press.current;
        if (!pressed || pressed.dragged || Math.abs(event.clientX - pressed.x) < DRAG) return;
        pressed.dragged = true;
        onStart(pressed.index);
      }}
      onPointerUp={() => {
        const pressed = press.current;
        press.current = null;
        if (!pressed) return;
        // A drag is the whole section; a press without one is where it ends.
        if (pressed.dragged) onEnd(pressed.index);
        else if (from != null) onEnd(from);
      }}
      onPointerCancel={() => {
        press.current = null;
      }}
    >
      <svg viewBox="0 0 1000 100" preserveAspectRatio="none" aria-hidden="true">
        <path className="fill" d={area} />
        <path className="line" d={line} />
      </svg>
      {section && (
        <i
          className="band"
          style={{ left: `${at(section[0])}%`, width: `${at(section[1]) - at(section[0])}%` }}
        />
      )}
      <Position cursor={cursor} at={at} from={from} />
    </div>
  );
}

/** The line at the position and the stretch from where a section starts: all that moves on the profile. */
function Position({
  cursor,
  at,
  from,
}: {
  cursor: CursorStore;
  at: (index: number) => number;
  from: number | null;
}) {
  const index = useCursor(cursor);
  if (index == null) return null;
  const here = at(index);
  const start = from == null ? here : at(from);
  return (
    <>
      {from != null && (
        <i
          className="band"
          style={{ left: `${Math.min(start, here)}%`, width: `${Math.abs(here - start)}%` }}
        />
      )}
      <i className="here" style={{ left: `${here}%` }} />
    </>
  );
}

/** The chart as paths in a 1000 × 100 box, broken where there is no value; a pace has faster on top. */
function shape(chart: ActivityChart, xs: number[]) {
  const [lo, hi] = rangeOf(chart.values, !!chart.fromZero);
  const total = xs.at(-1) || 1;
  const runs: string[][] = [];
  let run: string[] | null = null;
  for (const i of sampleIndices(xs.length, POINTS)) {
    const v = chart.values[i];
    if (v == null) {
      run = null;
      continue;
    }
    const share = Math.min(1, Math.max(0, (v - lo) / (hi - lo)));
    // A little room above and below, so the ends of the range are not cut.
    const y = 4 + (chart.inverted ? share : 1 - share) * 86;
    if (!run) runs.push((run = []));
    run.push(`${(((xs[i] ?? 0) / total) * 1000).toFixed(1)} ${y.toFixed(1)}`);
  }
  const x = (point: string | undefined) => point?.split(' ')[0] ?? '0';
  return {
    line: runs.map((r) => `M${r.join('L')}`).join(''),
    area: runs.map((r) => `M${x(r[0])} 100L${r.join('L')}L${x(r.at(-1))} 100Z`).join(''),
  };
}

/** Play, the position and the replay's speed. */
function ReplayBar({ replay }: { replay: Replay }) {
  return (
    <div className="areplay" role="group" aria-label={t('replay.title')}>
      <button
        type="button"
        className="play"
        aria-label={replay.playing ? t('replay.pause') : t('replay.play')}
        aria-pressed={replay.playing}
        onClick={replay.toggle}
      >
        <MaterialIcon name={replay.playing ? 'pause' : 'play_arrow'} />
      </button>
      <Seek replay={replay} />
      <div className="speeds" role="group" aria-label={t('replay.speed')}>
        {SPEEDS.map((s) => (
          <button key={s} type="button" aria-pressed={s === replay.speed} onClick={() => replay.setSpeed(s)}>
            {s}×
          </button>
        ))}
      </div>
    </div>
  );
}

function Seek({ replay }: { replay: Replay }) {
  const current = replay.timeAt(useCursor(replay.cursor));
  return (
    <>
      <input
        type="range"
        min={0}
        max={Math.round(replay.total)}
        step={1}
        value={Math.round(current)}
        aria-label={t('replay.seek')}
        aria-valuetext={formatDuration(current)}
        onChange={(e) => replay.seek(Number(e.target.value))}
      />
      <span className="num">{formatDuration(current)}</span>
    </>
  );
}

/** What the route's colours mean: the slow end and the fast one, or the low and the high. */
function Legend({
  series,
  metric,
  chart,
  format,
}: {
  series: Series;
  metric: Metric;
  chart: ActivityChart;
  format: Format;
}) {
  const ends = useMemo(() => {
    const values = metricValues(series, metric);
    const lo = values ? quantile(values, 0.02) : null;
    const hi = values ? quantile(values, 0.98) : null;
    if (lo == null || hi == null || hi <= lo) return null;
    const write = (v: number) =>
      metric === 'speed'
        ? format.speedFor(v, chart.key === 'pace')
        : metric === 'alt'
          ? format.elevation(v)
          : chartValue(chart, v, locale);
    return [write(lo), write(hi)];
  }, [series, metric, chart, format]);
  if (!ends) return null;
  return (
    <div className="alegend num" aria-hidden="true">
      <span>{ends[0]}</span>
      <i style={{ background: `linear-gradient(90deg, ${RAMP.join(', ')})` }} />
      <span>{ends[1]}</span>
    </div>
  );
}
