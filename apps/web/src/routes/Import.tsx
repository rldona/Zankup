import { profileSummaryQuery, sourcesQuery, type SyncRun } from '@zankup/core';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';

import { api } from '../api';
import '../form/form.css';
import '../home/home.css';
import { locale, t } from '../i18n';
import { Bring } from '../import/Bring';
import '../import/import.css';
import { LastImport } from '../import/LastImport';
import { MaterialIcon } from '../MaterialIcon';
import { PageSkeleton } from '../Skeleton';
import { CompareWithStrava } from '../stats/Compare';
import { active, keyRejected, useSync } from '../sync';
import { SyncProgress } from '../SyncProgress';

/** Up to date: the last sync ended well, less than a day ago. */
const fresh = (run: SyncRun | undefined) =>
  run?.status === 'success' &&
  Date.now() - new Date(run.finished_at ?? run.started_at).getTime() < 24 * 3600_000;

const when = (run: SyncRun) =>
  new Date(run.finished_at ?? run.started_at).toLocaleString(locale, {
    dateStyle: 'medium',
    timeStyle: 'short',
  });

/**
 * Bringing activities in: Garmin now or its whole history, the files of other places (FIT, TCX, GPX, a
 * Garmin or a Strava export), how the last import ended and, after a Strava export, how Zankup's metrics
 * compare with its.
 */
export function Import() {
  const summary = useQuery(profileSummaryQuery(api));
  const sources = useQuery(sourcesQuery(api));
  const { runs, start, running } = useSync();
  const garmin = sources.data?.some((s) => s.kind === 'garmin' && s.configured) ?? false;
  const run = runs.find((r) => r.trigger !== 'import');
  // The title says how many there are: nothing until it can.
  if (summary.isPending || sources.isPending) return <PageSkeleton />;
  const count = summary.data?.all_time.reduce((sum, s) => sum + s.count, 0);
  const title = !count
    ? t('import.title')
    : garmin && fresh(run)
      ? t('import.upToDate', { count })
      : t('import.have', { count });
  return (
    <div className="todaypage importpage">
      <div className="wrap">
        <header className="importtop">
          <div>
            <h1>{title}</h1>
            <p>{t(garmin ? 'import.leadGarmin' : 'import.lead')}</p>
          </div>
          {garmin && (
            <div className="importsync">
              <button
                type="button"
                className="primary"
                onClick={() => start.mutate(false)}
                disabled={running || start.isPending}
              >
                <MaterialIcon name="sync" />
                {t('sync.now')}
              </button>
              {start.isError ? (
                <p role="alert">{start.error.message}</p>
              ) : run && active(run) ? (
                <SyncProgress run={run} />
              ) : (
                run &&
                (keyRejected(runs) ? (
                  <p role="status">
                    {t('renew.rejected')} <Link to="/garmin-key">{t('renew.link')}</Link>
                  </p>
                ) : (
                  <p role="status">
                    {run.status === 'success'
                      ? t('import.lastSync', { date: when(run), count: run.new_count })
                      : t('sync.error', { error: run.error ?? '' })}
                  </p>
                ))
              )}
            </div>
          )}
        </header>
      </div>
      <Bring />
      <div className="wrap todaybody">
        <div className="questions">
          <LastImport />
          {/* Once a Strava export is in: how close Zankup's metrics are to Strava's (from Stats, #318). */}
          <CompareWithStrava />
        </div>
        {garmin && (
          <section className="importhistory">
            <div>
              <h2>{t('import.missing')}</h2>
              <p className="soft">{t('sync.historyHelp')}</p>
            </div>
            <button type="button" onClick={() => start.mutate(true)} disabled={running || start.isPending}>
              {t('sync.historyStart')}
            </button>
          </section>
        )}
      </div>
    </div>
  );
}
