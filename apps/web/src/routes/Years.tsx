/**
 * Year by year (OS-1010), from Stats' links as the app's (#318): each year's distance, cumulative
 * through it, one line per year. It compares whole years, so it is not under Stats' period. The chart
 * stands over the years' table; a click on a year (or its line) makes it stand out, in the accent, the
 * others in the muted colour.
 */
import { formatters, progressQuery } from '@zankup/core';
import { useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';

import { api } from '../api';
import { locale, t } from '../i18n';
import { usePrefs } from '../prefs';
import { ChartSkeleton, Pulse } from '../Skeleton';
import { ProgressChart } from '../stats/charts';
import { TableScroll } from '../stats/parts';
import { useResolvedTheme } from '../theme';
import { InfoTip } from '../ui';
import '../stats/stats.css';

export function Years() {
  const lines = useQuery(progressQuery(api));
  const prefs = usePrefs();
  const unit = useMemo(() => formatters(prefs).unit, [prefs]);
  const theme = useResolvedTheme();
  const thisYear = new Date().getFullYear();
  const [selected, setSelected] = useState(thisYear);
  const scale = unit === 'km' ? 1000 : 1609.344;
  // Newest first, as the chart's lines are read: this year on top.
  const years = [...(lines.data ?? [])].sort((a, b) => b.year - a.year);
  return (
    <section className="page you years">
      <div className="titlebar">
        <h1>{t('stats.progress')}</h1>
        <InfoTip text={t('stats.progressNote')} />
      </div>
      {lines.isPending ? (
        <Pulse className="yearspanel">
          <ChartSkeleton height={320} />
        </Pulse>
      ) : lines.data?.length ? (
        <div className="yearspanel">
          <ProgressChart
            lines={lines.data}
            selected={selected}
            theme={theme}
            distanceUnit={unit}
            height={360}
            className="yearschart"
            onSelect={setSelected}
          />
          {/* In place of a legend: each year and its total; a year's button makes its line stand out. */}
          <TableScroll label={t('stats.progress')}>
            <table className="years">
              <thead>
                <tr>
                  <th scope="col">{t('stats.mode.year')}</th>
                  <th scope="col" className="num">
                    {t('feed.stat.distance')}
                  </th>
                </tr>
              </thead>
              <tbody>
                {years.map((l) => (
                  <tr key={l.year} className={l.year === selected ? 'on' : undefined}>
                    <th scope="row">
                      <button
                        type="button"
                        className="yearpick"
                        aria-pressed={l.year === selected}
                        onClick={() => setSelected(l.year)}
                      >
                        <i aria-hidden="true" />
                        {l.year}
                      </button>
                    </th>
                    <td className="num">
                      {Math.round((l.cumulative_m.at(-1) ?? 0) / scale).toLocaleString(locale)} {unit}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableScroll>
        </div>
      ) : (
        <p className="note">{t('stats.empty')}</p>
      )}
    </section>
  );
}
