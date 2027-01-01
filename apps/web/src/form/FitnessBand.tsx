/**
 * Fitness at the top of its section: how it stands against the start of the range in one sentence, and
 * its line over the fatigue's. The slider (or the pointer over the chart) reads any day of the range.
 */
import {
  FITNESS_RANGES,
  fitnessChange,
  fitnessQuery,
  rangePeriod,
  untilToday,
  type FitnessRange,
} from '@zankup/core';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';

import { api } from '../api';
import { More } from '../home/Columns';
import { t } from '../i18n';
import { savedFitnessRange, saveFitnessRange, shortDate, useToday } from '../progress/fitness/data';

type Day = { day: string; load: number; ctl: number; atl: number; tsb: number };

/** The API's days end at the last activity: from there both averages fade day by day, up to today. */
function toToday(days: Day[], today: Date): Day[] {
  const out = untilToday(days, today);
  for (let i = days.length; i < out.length; i++) {
    const before = out[i - 1];
    const day = out[i];
    // The freshness of a day is what the one before left: its fitness less its fatigue.
    if (before && day) out[i] = { ...day, atl: before.atl * (6 / 7), tsb: before.ctl - before.atl };
  }
  return out;
}

const written = (v: number) =>
  String(Math.round(v))
    .replace('-', '\u2212')
    .replace(/^\u22120$/, '0');

export function FitnessBand() {
  const today = useToday();
  const [range, setRange] = useState<FitnessRange>(() => savedFitnessRange('3m'));
  // The last range stays on screen while another loads.
  const [before, setBefore] = useState(range);
  const fitness = useQuery({
    ...fitnessQuery(api, rangePeriod(range, new Date(`${today}T12:00:00`))),
    placeholderData: keepPreviousData,
  });
  const days = useMemo(
    () => toToday(fitness.data ?? [], new Date(`${today}T12:00:00`)),
    [fitness.data, today],
  );
  const [picked, setPicked] = useState<number | null>(null);
  const last = days.length - 1;
  const index = Math.min(picked ?? last, last);
  const day = days[index];
  const now = days[last];
  const first = days[0];
  // The range on screen, whose start the sentence speaks of.
  const shown = fitness.isPlaceholderData ? before : range;
  // A newer account has nothing at the range's start to compare with.
  const whole = !!first && first.day <= rangePeriod(shown, new Date(`${today}T12:00:00`)).from;
  const change = whole && now ? fitnessChange(first.ctl, now.ctl) : null;

  return (
    <section className="hero fithero">
      <div className="wrap">
        <div className="herotop">
          <div className="herotext">
            <h1>
              {!now
                ? t('nav.form')
                : !change
                  ? t('form.titleOnly', { score: Math.round(now.ctl) })
                  : t(
                      change.direction === 'none'
                        ? 'form.titleSame'
                        : change.direction === 'up'
                          ? 'form.titleUp'
                          : 'form.titleDown',
                      {
                        score: Math.round(now.ctl),
                        points: Math.abs(change.points),
                        since: t(`form.since.${shown}`),
                      },
                    )}
            </h1>
            <p className="lead">{t('form.lead')}</p>
          </div>
          <div className="fitranges" role="group" aria-label={t('form.range')}>
            {FITNESS_RANGES.map((r) => (
              <button
                key={r}
                type="button"
                aria-pressed={r === range}
                onClick={() => {
                  setBefore(shown);
                  setRange(r);
                  saveFitnessRange(r);
                  setPicked(null);
                }}
              >
                {t(`form.range.${r}`)}
              </button>
            ))}
          </div>
        </div>
        {fitness.isPending ? (
          <div className="fitwait" aria-busy="true">
            <span className="vh" role="status">
              {t('common.loading')}
            </span>
          </div>
        ) : !day ? (
          <p className="fitnone">{t('form.noFitness')}</p>
        ) : (
          <>
            <p className="fitday">{index === last ? t('home.today') : shortDate(day.day, true)}</p>
            <dl className="fitfigs">
              <div className="ctl">
                <dt>{t('form.fitness')}</dt>
                <dd>{written(day.ctl)}</dd>
              </div>
              <div className="atl">
                <dt>{t('form.fatigue')}</dt>
                <dd>{written(day.atl)}</dd>
              </div>
              <div>
                <dt>{t('form.freshness')}</dt>
                <dd>{written(day.tsb)}</dd>
              </div>
            </dl>
            {days.length > 1 && (
              <>
                <Lines days={days} index={index} onPick={setPicked} />
                <input
                  type="range"
                  min={0}
                  max={last}
                  value={index}
                  aria-label={t('form.day')}
                  aria-valuetext={`${shortDate(day.day, true)}: ${t('form.fitness')} ${written(day.ctl)}, ${t('form.fatigue')} ${written(day.atl)}, ${t('form.freshness')} ${written(day.tsb)}`}
                  onChange={(e) => setPicked(Number(e.target.value))}
                />
              </>
            )}
            <More to="/progress/fitness">{t('form.openFitness')}</More>
          </>
        )}
      </div>
    </section>
  );
}

function Lines({ days, index, onPick }: { days: Day[]; index: number; onPick: (index: number) => void }) {
  const last = days.length - 1;
  const { ctl, atl } = useMemo(() => {
    const all = days.flatMap((d) => [d.ctl, d.atl]);
    // A loop inside reduce, not Math.max(...): two years are fine, but so is any length.
    const lo = all.reduce((a, b) => Math.min(a, b), Infinity);
    const hi = all.reduce((a, b) => Math.max(a, b), -Infinity);
    const span = hi - lo || 1;
    const line = (key: 'ctl' | 'atl') =>
      days
        .map(
          (d, i) =>
            `${((i / (days.length - 1)) * 1000).toFixed(1)},${(94 - ((d[key] - lo) / span) * 88).toFixed(1)}`,
        )
        .join(' ');
    return { ctl: line('ctl'), atl: line('atl') };
  }, [days]);
  return (
    <div
      className="fitplot"
      onPointerMove={(event) => {
        const box = event.currentTarget.getBoundingClientRect();
        if (!box.width) return;
        const share = Math.min(1, Math.max(0, (event.clientX - box.left) / box.width));
        onPick(Math.round(share * last));
      }}
    >
      <svg viewBox="0 0 1000 100" preserveAspectRatio="none" aria-hidden="true">
        <polygon points={`0,100 ${ctl} 1000,100`} />
        <polyline className="atl" points={atl} />
        <polyline className="ctl" points={ctl} />
      </svg>
      <i style={{ left: `${(index / last) * 100}%` }} />
    </div>
  );
}
