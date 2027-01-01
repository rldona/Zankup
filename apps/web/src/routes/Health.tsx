import { healthDaysQuery, type HealthDay, type MessageKey } from '@zankup/core';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router';

import { api } from '../api';
import { Ahead } from '../empty/art';
import { EmptyBand } from '../empty/EmptyBand';
import { HealthSources } from '../empty/HealthSources';
import '../form/form.css';
import { longDay, sourceName, sourcesOf } from '../health/names';
import { ReadinessBand } from '../health/ReadinessBand';
import { SleepBand } from '../health/SleepBand';
import { Trends } from '../health/Trends';
import { useHealthSync, type HealthSyncState } from '../health/useHealthSync';
import { WeightFigure } from '../health/Weight';
import { More } from '../home/Columns';
import '../home/home.css';
import '../health/health.css';
import { locale, t } from '../i18n';
import { MaterialIcon } from '../MaterialIcon';
import { useWelcomeState } from '../sample/useWelcomeState';
import { localToday } from '../week/today';

const PERIODS = { '30': 30, '90': 90, '365': 365 } as const;
type PeriodKey = keyof typeof PERIODS;

const one = (n: number) => n.toLocaleString(locale, { maximumFractionDigits: 1 });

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
 * Health (OS-606): last night with its stages, the readiness and what holds it back, then each figure
 * over the period against its average, and at the foot the weight (OS-1009) and the night's vitals. Each
 * figure says which source it comes from (OS-605); those Zankup works out say so too (OS-1011).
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
    return { start: localToday(start), end: localToday(end) };
  }, [today, period]);
  // Another period keeps the figures on screen while it loads.
  const days = useQuery({
    ...healthDaysQuery(api, range.start, range.end),
    placeholderData: keepPreviousData,
  });
  const sync = useHealthSync();

  const list = days.data ?? [];
  // Never any health data: where it can come from (OS-809). Only none in this period: the notice.
  const state = useWelcomeState();
  const nothing = days.isSuccess && list.length === 0 && state?.health === false;
  // The figures run over the whole period chosen, a gap where a day has no data (as on the app), so a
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

  return (
    <div className="todaypage formpage healthpage">
      {nothing ? (
        <EmptyBand title={t('empty.health.title')} lead={t('empty.health.lead')} art={<Ahead />} />
      ) : (
        <SleepBand
          day={list.findLast((d) => d.sleep)}
          today={today}
          loading={days.isPending}
          actions={
            <>
              <button type="button" aria-busy={sync.busy} disabled={sync.busy} onClick={sync.start}>
                <span className={sync.busy ? 'spinning' : undefined}>
                  <MaterialIcon name="sync" />
                </span>
                {t('health.sync')}
              </button>
              <Link to="/settings/health" aria-label={t('health.settings')} title={t('health.settings')}>
                <MaterialIcon name="settings" />
              </Link>
            </>
          }
        />
      )}
      <SyncNotice state={sync.state} onClose={sync.close} />
      {list.length > 0 && <ReadinessBand day={list.findLast((d) => d.readiness)} today={today} />}

      <div className="wrap todaybody">
        {days.isError && <p className="warn">{t('common.error')}</p>}
        {nothing && <HealthSources garmin={state.garmin} />}
        {days.isSuccess && !nothing && (
          <>
            <div className="trendbar">
              <div className="fitranges" role="group" aria-label={t('stats.period')}>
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
              {list.length > 0 && <p className="soft">{t('health.meanLine')}</p>}
            </div>
            {list.length > 0 ? (
              <Trends days={span} today={today} />
            ) : (
              <div className="col">
                <p>{t('health.none')}</p>
                <More to="/settings/health">{t('health.connect')}</More>
              </div>
            )}
          </>
        )}
        {!days.isPending && (
          <section className="formpart" aria-label={t('health.more')}>
            <dl className="thresholds">
              <WeightFigure />
              <Vital list={list} today={today} of="spo2" unit="%" />
              <Vital list={list} today={today} of="respiration" unit="rpm" />
            </dl>
            {list.length > 0 && <More to="/settings/health">{t('health.sourcesLink')}</More>}
          </section>
        )}
      </div>
    </div>
  );
}

/** A figure of the night with nothing to compare: its latest reading, its day and its source. */
function Vital({
  list,
  today,
  of,
  unit,
}: {
  list: HealthDay[];
  today: string;
  of: 'spo2' | 'respiration';
  unit: string;
}) {
  const day = list.findLast((d) => d[of]);
  const value = day?.[of];
  if (!day || !value) return null;
  return (
    <div>
      <dt>{t(`health.${of}`)}</dt>
      <dd>
        {one(value.value)} {unit}
      </dd>
      <dd className="soft">
        {day.day === today ? t('health.lastNight') : longDay(day.day)} · {sourcesOf(value)}
      </dd>
    </div>
  );
}
