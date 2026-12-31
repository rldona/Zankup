/**
 * How Zankup's metrics compare with what Strava computed, for people who imported an export (OS-323).
 * On Settings → Import, under the imports, as the app's (#318): it is about an imported export, not
 * about Stats' period.
 */
import { stravaComparisonQuery } from '@zankup/core';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router';

import { api } from '../api';
import { locale, t } from '../i18n';
import { useResolvedTheme } from '../theme';
import { InfoTip } from '../ui';
import { ComparisonChart } from './charts';

const COMPARED = ['effort', 'grade_adjusted_distance', 'calories'] as const;

type Metric = { r2?: number | null; ratio?: number | null };

/** How close the two are, from how the points follow each other and how far apart their means are. */
function verdict({ r2, ratio }: Metric): 'same' | 'close' | 'apart' {
  if (r2 == null || ratio == null) return 'apart';
  const off = Math.abs(ratio - 1);
  if (r2 >= 0.9 && off <= 0.05) return 'same';
  return r2 >= 0.7 && off <= 0.15 ? 'close' : 'apart';
}

/** 1.003 → "+0,3 %". */
const difference = (ratio: number | null | undefined) =>
  ratio == null
    ? '–'
    : (ratio - 1).toLocaleString(locale, {
        style: 'percent',
        signDisplay: 'exceptZero',
        maximumFractionDigits: 1,
      });

export function CompareWithStrava() {
  const theme = useResolvedTheme();
  const comparison = useQuery(stravaComparisonQuery(api));
  const [metric, setMetric] = useState<(typeof COMPARED)[number]>('effort');
  const data = comparison.data;
  if (!data || data.metrics.every((m) => m.count < 3)) return null;
  const current = data.metrics.find((m) => m.metric === metric);
  const number = (v: number | null | undefined, digits = 2) =>
    v == null ? '–' : v.toLocaleString(locale, { maximumFractionDigits: digits });
  const enough = current && current.count >= 3;
  return (
    <section className="col compare-strava">
      <div className="youhead">
        <h2>{t(enough ? `compare.verdict.${verdict(current)}` : 'compare.title')}</h2>
        <InfoTip text={t('compare.help')} />
      </div>
      <div className="fitranges" role="group" aria-label={t('compare.metric')}>
        {COMPARED.map((m) => (
          <button key={m} type="button" aria-pressed={m === metric} onClick={() => setMetric(m)}>
            {t(`compare.${m}`)}
          </button>
        ))}
      </div>
      {enough ? (
        <>
          <div className="comparebody">
            <ComparisonChart
              points={current.points}
              theme={theme}
              label={t('compare.chart', { metric: t(`compare.${metric}`) })}
            />
            <dl>
              <div>
                <dt>{t('compare.total')}</dt>
                <dd>{difference(current.ratio)}</dd>
              </div>
              <div>
                <dt>{t('compare.maeEach')}</dt>
                <dd>{number(current.mae, 1)}</dd>
              </div>
              <div>
                <dt>R²</dt>
                <dd>{number(current.r2, 3)}</dd>
              </div>
              <div>
                <dt>{t('compare.countLong')}</dt>
                <dd>{number(current.count)}</dd>
              </div>
            </dl>
          </div>
          <details>
            <summary>{t('compare.largest')}</summary>
            <ul className="rows">
              {current.largest.map((p) => (
                <li key={p.activity_id}>
                  <Link to={`/activities/${p.activity_id}`}>
                    {t('compare.activity', { id: p.activity_id })}
                  </Link>
                  <span className="num">
                    Zankup {number(p.ours, 0)} · Strava {number(p.strava, 0)}
                  </span>
                </li>
              ))}
            </ul>
          </details>
        </>
      ) : (
        <p className="soft">{t('compare.notEnough')}</p>
      )}
      {metric === 'effort' && data.effort_scale && (
        <details>
          <summary>{t('compare.scale')}</summary>
          <p className="soft">
            {t('compare.scaleHelp', { r2: number(data.effort_scale.r2, 3), count: data.effort_scale.count })}
          </p>
          <p className="num">
            {data.effort_scale.coefficients.map((c, i) => `Z${i + 1}: ${number(c, 3)}`).join(' · ')}
          </p>
        </details>
      )}
    </section>
  );
}
