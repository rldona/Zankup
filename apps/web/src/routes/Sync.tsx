import { locale, t } from '../i18n';
import { useSync } from '../sync';
import { SyncProgress } from '../SyncProgress';

/**
 * The Sync screen (OS-209, OS-226, docs/web-redesign.md): sync now in the header, the latest run as a
 * row of figures, loading the whole history, and the latest runs as a table.
 */
export function Sync() {
  const { runs, latest, running, start } = useSync();
  return (
    <section className="page syncpage">
      <div className="titlebar">
        <h1>{t('sync.title')}</h1>
        <button
          type="button"
          className="primary"
          onClick={() => start.mutate(false)}
          disabled={running || start.isPending}
        >
          {t('sync.now')}
        </button>
      </div>
      <p className="note">{t('sync.auto')}</p>
      {start.isError && (
        <p className="note" role="alert">
          {start.error.message}
        </p>
      )}
      {latest && <SyncProgress run={latest} figures />}

      <section className="syncsection">
        <h2>{t('sync.history')}</h2>
        <p className="syncdesc">{t('sync.historyHelp')}</p>
        <button type="button" onClick={() => start.mutate(true)} disabled={running || start.isPending}>
          {t('sync.historyStart')}
        </button>
      </section>

      {runs.length > 0 && (
        <section className="syncsection">
          <h2>{t('sync.recent')}</h2>
          <div className="scroll" tabIndex={0} role="region" aria-label={t('sync.recent')}>
            <table>
              <thead>
                <tr>
                  <th scope="col">{t('sync.col.trigger')}</th>
                  <th scope="col">{t('sync.col.date')}</th>
                  <th scope="col">{t('sync.col.result')}</th>
                  <th scope="col" className="num">
                    {t('sync.col.status')}
                  </th>
                </tr>
              </thead>
              <tbody>
                {runs.map((run) => (
                  <tr key={run.id}>
                    <td>
                      <b>{t(`sync.trigger.${run.trigger}`)}</b>
                    </td>
                    <td>
                      {new Date(run.started_at).toLocaleString(locale, {
                        dateStyle: 'medium',
                        timeStyle: 'short',
                      })}
                    </td>
                    <td>
                      {run.status === 'success' && t('sync.success', { count: run.new_count })}
                      {run.error}
                    </td>
                    <td className={`num syncstatus ${run.status}`}>{t(`sync.status.${run.status}`)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </section>
  );
}
