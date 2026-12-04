/**
 * Static pieces in plain SVG or CSS (OS-215): no library, drawn with the theme's CSS variables, so they
 * cost nothing to load and change with the theme on their own. Charts with data use ECharts.
 */
import { formatDuration, routeThumbnail, zoneScale } from '@zankup/core';

/** Time in each HR zone as one stacked bar, in the heart rate's one hue from light to dark. */
export function ZoneBar({ seconds, label }: { seconds: number[]; label: string }) {
  const total = seconds.reduce((a, b) => a + b, 0) || 1;
  const colours = zoneScale('hr', seconds.length);
  return (
    <div className="zbar" role="img" aria-label={label}>
      {seconds.map((s, i) => (
        <i
          key={i}
          style={{ width: `${(s / total) * 100}%`, background: colours[i] }}
          title={`Z${i + 1} · ${formatDuration(s)}`}
        />
      ))}
    </div>
  );
}

/** The route of an activity, as on the feed's cards. */
export function RouteShape({
  route,
  label,
  colour = 'var(--accent)',
}: {
  route: string | null;
  label: string;
  colour?: string;
}) {
  const points = routeThumbnail(route);
  if (!points) return null;
  return (
    <svg
      className="thumb"
      viewBox="0 0 88 64"
      role="img"
      aria-label={label}
      style={{ ['--sport' as string]: colour }}
    >
      <polyline points={points} />
    </svg>
  );
}

/**
 * A trend in a row (Home's form, VO₂ max, FTP): a 1.5 px line in the text colour, no axes, no fill.
 * Plain SVG, so a row of figures does not load the chart library; the figure beside it says the value.
 */
export function Trend({
  values,
  width = 120,
  height = 28,
  stretch = false,
}: {
  values: number[];
  width?: number;
  height?: number;
  /** Fill the width its box gives it instead of keeping `width` (Health's weight row). */
  stretch?: boolean;
}) {
  if (values.length < 2) return null;
  const min = Math.min(...values);
  const span = Math.max(...values) - min || 1;
  const pad = 3;
  const points = values
    .map((v, i) => {
      const x = (i * width) / (values.length - 1);
      const y = pad + (1 - (v - min) / span) * (height - 2 * pad);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
  return (
    <svg
      className="trend"
      viewBox={`0 0 ${width} ${height}`}
      width={stretch ? '100%' : width}
      height={height}
      preserveAspectRatio={stretch ? 'none' : undefined}
      aria-hidden="true"
    >
      <polyline points={points} />
    </svg>
  );
}
