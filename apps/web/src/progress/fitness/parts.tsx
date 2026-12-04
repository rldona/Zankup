/**
 * A small line (ECharts) for a figure: where it started, written before it, and today, marked. Progress
 * no longer draws it; the activity's Context section (detail/Context.tsx) still does.
 */
import { useMemo } from 'react';

import { EChart } from '../../charts/EChart';
import { useResolvedTheme } from '../../theme';
import { palette } from './data';

/**
 * A card's line (ECharts, as every chart with data): where it started, written before it, and today,
 * marked. `inverse` puts the lower values on top (a faster time); `level` draws today's level across.
 */
export function CardLine({
  values,
  label,
  first,
  inverse = false,
  area = false,
  level = false,
}: {
  values: number[];
  label: string;
  /** The first value as written before the line. */
  first: string;
  inverse?: boolean;
  area?: boolean;
  level?: boolean;
}) {
  const theme = useResolvedTheme();
  const option = useMemo(() => {
    const c = palette(theme);
    const last = values.length - 1;
    return {
      grid: { left: first.length * 8 + 14, right: 14, top: 14, bottom: 14 },
      xAxis: { type: 'category', show: false, boundaryGap: false, data: values.map((_, i) => i) },
      yAxis: { type: 'value', show: false, scale: true, inverse },
      series: [
        {
          id: 'line',
          type: 'line',
          data: values,
          symbol: 'none',
          silent: true,
          lineStyle: { color: c.accent, width: 2.5 },
          areaStyle: area ? { color: c.accent, opacity: 0.15 } : undefined,
          markLine: level
            ? {
                silent: true,
                symbol: 'none',
                label: { show: false },
                lineStyle: { color: c.muted, type: 'solid', width: 1, opacity: 0.6 },
                data: [{ yAxis: values[last] }],
              }
            : undefined,
        },
        {
          id: 'halo',
          type: 'scatter',
          silent: true,
          data: [[last, values[last]]],
          symbolSize: 22,
          itemStyle: { color: c.accent, opacity: 0.25 },
        },
        {
          id: 'ends',
          type: 'scatter',
          silent: true,
          data: [
            {
              value: [0, values[0]],
              symbolSize: 10,
              itemStyle: { color: c.surface, borderColor: c.accent, borderWidth: 2.5 },
              label: {
                show: true,
                position: 'left',
                distance: 8,
                formatter: first,
                color: c.muted,
                fontSize: 12,
              },
            },
            { value: [last, values[last]], symbolSize: 11, itemStyle: { color: c.accent } },
          ],
        },
      ],
    };
  }, [values, theme, first, inverse, area, level]);
  return <EChart option={option} theme={theme} height={84} summary={label} className="fxspark" />;
}
