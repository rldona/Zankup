import type { SyncRun } from '@zankup/core';

import { t } from './i18n';
import { active } from './sync';

/** What a run is doing or how it ended, in a sentence. */
function sentence(run: SyncRun): string {
  if (run.status === 'queued') return t('sync.queued');
  if (run.status === 'running') return t('sync.running');
  if (run.status === 'success') return t('sync.success', { count: run.new_count });
  return t('sync.error', { error: run.error ?? '' });
}

/**
 * What a run is doing or how it ended, and its numbers: in a sentence and a line (the sync sheet), or
 * with `figures` as a row of figures between hairlines (the Sync screen).
 */
export function SyncProgress({ run, figures = false }: { run: SyncRun; figures?: boolean }) {
  const p = run.progress;
  const notes = (
    <>
      {active(run) && p.windows != null && p.windows > 1 && p.window != null && (
        <>
          <progress max={p.windows} value={p.window} />
          <p className="note">{t('sync.window', { window: p.window, windows: p.windows })}</p>
        </>
      )}
      {run.pending_imports > 0 && <p className="note">{t('sync.pending', { count: run.pending_imports })}</p>}
      {!!p.no_fit && <p className="note">{t('sync.noFit', { count: p.no_fit })}</p>}
    </>
  );
  if (figures)
    return (
      <div className="syncprogress" aria-live="polite">
        <dl className="syncfigs num">
          <div className="wide">
            <dt>{t('sync.result')}</dt>
            <dd>{sentence(run)}</dd>
          </div>
          {p.listed != null && (
            <>
              <div>
                <dt>{t('sync.found')}</dt>
                <dd>{p.listed}</dd>
              </div>
              <div>
                <dt>{t('sync.new')}</dt>
                <dd>{p.new ?? 0}</dd>
              </div>
              <div>
                <dt>{t('sync.downloaded')}</dt>
                <dd>{p.downloaded ?? 0}</dd>
              </div>
            </>
          )}
        </dl>
        {notes}
      </div>
    );
  return (
    <div className="syncprogress" aria-live="polite">
      <p>
        <b>{sentence(run)}</b>
      </p>
      {p.listed != null && (
        <p className="note num">
          {t('sync.counts', { listed: p.listed, new: p.new ?? 0, downloaded: p.downloaded ?? 0 })}
        </p>
      )}
      {notes}
    </div>
  );
}
