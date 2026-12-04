import {
  healthDaysQuery,
  healthNightQuery,
  relativeDay,
  SOURCE_ICONS,
  formatHoursMinutes,
  type HealthDay,
  type HealthSourceName,
  type MessageKey,
} from '@zankup/core';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router';

import { ZankupMark } from '../Mark';
import { MaterialIcon } from '../MaterialIcon';

import { api } from '../api';
import { HeartChart, ReadinessChart, SleepChart } from '../health/charts';
import { sourceName } from '../health/names';
import { useHealthSync, type HealthSyncState } from '../health/useHealthSync';
import { SleepTiles, StageLanes } from '../health/SleepNight';
import { WeightCard } from '../health/Weight';
import { locale, t } from '../i18n';
import { useResolvedTheme } from '../theme';
import { localToday } from '../week/today';
import { HealthSkeleton } from '../Skeleton';

const PERIODS = { '30': 30, '90': 90, '365': 365 } as const;
type PeriodKey = keyof typeof PERIODS;

const isoDay = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

function from(source: HealthSourceName, others: HealthSourceName[]) {
  return others.length
    ? t('health.fromAlso', { source: sourceName(source), others: others.map(sourceName).join(', ') })
    : t('health.from', { source: sourceName(source) });
}

/** Where a figure comes from: the source's mark beside its label, the full text as its title. */
function SourceMark({ source, label }: { source: HealthSourceName; label: string }) {
  const icon = SOURCE_ICONS[source];
  return (
    <svg className="source" viewBox={icon.viewBox} role="img" aria-label={label}>
      <title>{label}</title>
      <path d={icon.d} />
    </svg>
  );
}

const one = (n: number) => n.toLocaleString(locale, { maximumFractionDigits: 1 });

const longDay = (day: string) =>
  new Date(`${day}T12:00:00`).toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long' });

/**
 * "Bring now"'s progress and result, as the activities' sync: a notice at the bottom right with what
 * is being fetched, which says when the data is in and then closes on its own.
 */
function SyncNotice({ state, onClose }: { state: HealthSyncState; onClose: () => void }) {
  if (state.phase === 'idle' || state.phase === 'starting') return null;
  const text =
    state.phase === 'running'
      ? t('health.syncRunning', {
          sources: new Intl.ListFormat(locale, { type: 'conjunction' }).format(state.sources.map(sourceName)),
        })
      : state.phase === 'done'
        ? t('health.syncDone')
        : state.phase === 'slow'
          ? t('health.syncSlow')
          : state.phase === 'none'
            ? t('health.syncNone')
            : t('common.error');
  const icon =
    state.phase === 'running'
      ? 'sync'
      : state.phase === 'done'
        ? 'check'
        : state.phase === 'error'
          ? 'error'
          : 'info';
  return (
    <div className={`sheet healthsync ${state.phase}`} role="status" aria-live="polite">
      <span className={state.phase === 'running' ? 'spinning' : undefined}>
        <MaterialIcon name={icon} />
      </span>
      <p>{text}</p>
      <button type="button" className="iconbtn" aria-label={t('sync.close')} onClick={onClose}>
        <MaterialIcon name="close" />
      </button>
    </div>
  );
}

/**
 * Health (OS-606): last night's sleep with its stages, today's readiness, HRV, resting HR and the
 * rest, and their trends, combined with the form (TSB) from training. Each figure says which source it
 * comes from when several recorded it (OS-605); the ones Zankup works out carry its mark (OS-1011).
 * Today's figures in one row, last night's stages on thin lanes, the trends as small charts stacked
 * on one axis, then the weight (OS-1009; docs/web-redesign.md).
 */
export function Health() {
  const [params, setParams] = useSearchParams();
  const period: PeriodKey =
    (params.get('days') as PeriodKey) in PERIODS ? (params.get('days') as PeriodKey) : '30';
  const [today] = useState(localToday);
  const range = useMemo(() => {
    const end = new Date(`${today}T12:00:00`);
    end.setDate(end.getDate() + 1);
    const start = new Date(end);
    start.setDate(start.getDate() - PERIODS[period]);
    return { start: isoDay(start), end: isoDay(end) };
  }, [today, period]);
  // Another period keeps the charts on screen while it loads, so they slide into the new one.
  const days = useQuery({
    ...healthDaysQuery(api, range.start, range.end),
    placeholderData: keepPreviousData,
  });
  const theme = useResolvedTheme();
  const sync = useHealthSync();

  const list = days.data ?? [];
  const lastNight = [...list].reverse().find((d) => d.sleep);
  const latest = list.at(-1);
  // The charts run over the whole period chosen, a gap where a day has no data (as on the app), so a
  // year shows where the history starts instead of stretching the last weeks across the width.
  const span = useMemo(() => {
    const byDay = new Map((days.data ?? []).map((d) => [d.day, d]));
    const out: HealthDay[] = [];
    const day = new Date(`${range.start}T00:00:00Z`);
    const last = new Date(`${range.end}T00:00:00Z`);
    while (day < last) {
      const key = day.toISOString().slice(0, 10);
      out.push(byDay.get(key) ?? ({ day: key } as HealthDay));
      day.setUTCDate(day.getUTCDate() + 1);
    }
    return out;
  }, [days.data, range]);

  // The trends' figures: each one's average over the days that have it.
  const average = (pick: (d: HealthDay) => number | null | undefined) => {
    const values = list.map(pick).filter((v): v is number => v != null);
    return values.length ? values.reduce((a, b) => a + b, 0) / values.length : null;
  };
  const sleepAvg = average((d) => d.sleep?.asleep_s);
  const hrvAvg = average((d) => d.hrv?.value);
  const restAvg = average((d) => d.resting_hr?.value);
  const readyAvg = average((d) => d.readiness?.score);
  const round = (n: number | null, unit = '') => (n == null ? '–' : `${Math.round(n)}${unit}`);

  return (
    <section className="page stats health">
      {/* As on the app: sync and the health settings in the header. The period is a visible
          segmented control instead of the app's header menu (docs/prototypes/web). */}
      <div className="titlebar">
        <h1>{t('nav.health')}</h1>
        <div className="seg periods" role="group" aria-label={t('stats.period')}>
          {(Object.keys(PERIODS) as PeriodKey[]).map((p) => (
            <button
              key={p}
              type="button"
              aria-pressed={p === period}
              onClick={() => setParams({ days: p }, { replace: true })}
            >
              {t(`health.period.${p}` as MessageKey)}
            </button>
          ))}
        </div>
        <button
          type="button"
          className="hsync"
          aria-label={t('health.sync')}
          title={t('health.sync')}
          aria-busy={sync.busy}
          disabled={sync.busy}
          onClick={sync.start}
        >
          <span className={sync.busy ? 'spinning' : undefined}>
            <MaterialIcon name="sync" />
          </span>
          <span className="hsynctext">{t('health.sync')}</span>
        </button>
        <Link
          to="/settings/health"
          className="iconbtn"
          aria-label={t('health.settings')}
          title={t('health.settings')}
        >
          <MaterialIcon name="settings" />
        </Link>
      </div>
      <SyncNotice state={sync.state} onClose={sync.close} />

      {days.isPending && <HealthSkeleton />}
      {days.isError && <p className="warn">{t('common.error')}</p>}
      {days.isSuccess && list.length === 0 && (
        <div className="panel empty">
          <p>{t('health.none')}</p>
          <p className="note">
            <Link to="/settings/health">{t('health.connect')} ›</Link>
          </p>
        </div>
      )}

      {/* Today's figures in one row, then last night, then the trends; the weight closes them. */}
      {latest && <Today day={latest} />}
      {lastNight?.sleep && <LastNight day={lastNight} sleep={lastNight.sleep} />}

      <section className="hsection">
        {list.length > 1 && (
          <>
            <h2>{t('health.trends', { period: t(`health.period.${period}` as MessageKey) })}</h2>
            <section className="htrend">
              <div>
                <h3>{t('health.sleep')}</h3>
                <p className="hvalue num">{sleepAvg == null ? '–' : formatHoursMinutes(sleepAvg)}</p>
                <p className="hnote">{t('health.average')}</p>
              </div>
              <SleepChart days={span} theme={theme} />
            </section>
            <section className="htrend">
              <div>
                <h3>{t('health.heart')}</h3>
                <p className="hvalue num">
                  {round(hrvAvg, ' ms')} · {round(restAvg, ' bpm')}
                </p>
                <p className="hnote">{t('health.average')}</p>
              </div>
              <HeartChart days={span} theme={theme} />
            </section>
            <section className="htrend">
              <div>
                <h3>{t('health.readinessAndForm')}</h3>
                <p className="hvalue num">{round(readyAvg)}</p>
                <p className="hnote">{t('health.average')}</p>
                <p className="hnote">{t('health.readinessNote')}</p>
              </div>
              <ReadinessChart days={span} theme={theme} />
            </section>
          </>
        )}
        {/* Weight after the trends (OS-1009), whether or not a source gives health data. */}
        <WeightCard />
      </section>
      {list.length > 0 && (
        <p className="note">
          <Link to="/settings/health">{t('health.sourcesLink')} ›</Link>
        </p>
      )}
    </section>
  );
}

function LastNight({ day, sleep }: { day: HealthDay; sleep: NonNullable<HealthDay['sleep']> }) {
  const night = useQuery(healthNightQuery(api, day.day));
  const clock = (iso: string) =>
    new Date(new Date(iso).getTime() + (sleep.utc_offset_s ?? 0) * 1000).toISOString().slice(11, 16);
  const mark = <SourceMark source={sleep.source} label={from(sleep.source, sleep.others)} />;
  return (
    <section className="hsection night">
      <div className="hhead">
        <h2>
          {relativeDay(day.day, localToday()) === 'today'
            ? t('health.lastNight')
            : t('health.nightOf', { day: longDay(day.day) })}
        </h2>
        <span className="note num">
          {clock(sleep.start_utc)} – {clock(sleep.end_utc)}
        </span>
      </div>
      <SleepTiles sleep={sleep} sourceMark={mark} />
      {night.data && night.data.stages.length > 0 ? (
        <StageLanes night={night.data} sleep={sleep} />
      ) : (
        <p className="note">
          {t('health.asleep')} · {clock(sleep.start_utc)}–{clock(sleep.end_utc)}
        </p>
      )}
    </section>
  );
}

function Today({ day }: { day: HealthDay }) {
  const r = day.readiness;
  const tiles: { key: MessageKey; value: string; source?: [HealthSourceName, HealthSourceName[]] }[] = [];
  // The same figures as the app, always: "–" while the day has no reading for one of them.
  const add = (key: MessageKey, v: HealthDay['hrv'], format: (n: number) => string) => {
    tiles.push({ key, value: v ? format(v.value) : '–', source: v ? [v.source, v.others] : undefined });
  };
  add('health.hrv', day.hrv, (n) => `${n.toFixed(0)} ms`);
  add('health.restingHr', day.resting_hr, (n) => `${n.toFixed(0)} bpm`);
  add('health.spo2', day.spo2, (n) => `${one(n)} %`);
  add('health.respiration', day.respiration, (n) => `${one(n)} rpm`);
  add('health.steps', day.steps, (n) => n.toLocaleString(locale));
  return (
    <section className="hsection">
      <h2>
        {relativeDay(day.day, localToday()) === 'today'
          ? t('health.today', { day: longDay(day.day) })
          : relativeDay(day.day, localToday()) === 'yesterday'
            ? t('health.yesterday', { day: longDay(day.day) })
            : longDay(day.day)}
      </h2>
      <div className="hfigs today">
        <article className="ready">
          {/* Readiness is Zankup's own, from the figures beside it: its mark says so. */}
          <div className="hlabel">
            <h3>{t('health.readiness')}</h3>
            <ZankupMark label={t('health.zankupScore')} />
          </div>
          <p className="hero num">{r ? r.score : '–'}</p>
          <p className="hnote">
            {r
              ? (
                  [
                    ['hrv', 'health.hrv'],
                    ['resting_hr', 'health.restingHr'],
                    ['sleep', 'health.sleep'],
                    ['form', 'stats.tsb'],
                  ] as const
                )
                  .filter(([k]) => r[k] != null)
                  .map(([k, label]) => `${t(label)} ${r[k]}`)
                  .join(' · ')
              : t('health.noReadiness')}
          </p>
        </article>
        {tiles.map((tile) => (
          <article key={tile.key}>
            <div className="hlabel">
              <h3>{t(tile.key)}</h3>
              {tile.source && <SourceMark source={tile.source[0]} label={from(...tile.source)} />}
            </div>
            <p className="hvalue num">{tile.value}</p>
          </article>
        ))}
      </div>
    </section>
  );
}
