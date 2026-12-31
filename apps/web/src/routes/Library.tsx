import { exportsQuery, type ExportOut, type ImportOut } from '@zankup/core';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef } from 'react';

import { api } from '../api';
import { locale, t } from '../i18n';
import { ACCEPTED, importing, megabytes, useImports, useUpload } from '../import/data';
import { CardTitle } from '../ui';

const date = (iso: string) => new Date(iso).toLocaleDateString(locale, { dateStyle: 'medium' });

// --- import (OS-404, OS-406) -----------------------------------------------------------------------

/** Choosing the files to import and following their upload (also in the Welcome, OS-808). */
export function ImportFiles() {
  const input = useRef<HTMLInputElement>(null);
  const { upload, progress } = useUpload();
  return (
    <>
      <div className="actions">
        <button
          type="button"
          className="primary"
          onClick={() => input.current?.click()}
          disabled={upload.isPending}
        >
          {t('import.choose')}
        </button>
        <input
          ref={input}
          type="file"
          multiple
          hidden
          accept={ACCEPTED}
          onChange={(e) => {
            const files = [...(e.target.files ?? [])];
            e.target.value = '';
            if (files.length) upload.mutate(files);
          }}
        />
      </div>
      {progress && (
        <div role="status">
          <p>
            {t('import.uploading', { name: progress.name })} · {megabytes(progress.sent)} /{' '}
            {megabytes(progress.size)}
          </p>
          <progress max={progress.size} value={progress.sent} />
        </div>
      )}
      {upload.isError && (
        <p className="warn" role="alert">
          {t('import.uploadError')}
        </p>
      )}
    </>
  );
}

/** The imports so far, newest first, followed while one is waiting or running; `quiet` says nothing if none. */
export function ImportList({ quiet = false }: { quiet?: boolean }) {
  const imports = useImports();
  return (
    <>
      {!quiet && imports.data?.length === 0 && <p className="note">{t('import.none')}</p>}
      <ul className="rows imports">
        {imports.data?.map((i) => (
          <ImportRow key={i.id} item={i} />
        ))}
      </ul>
    </>
  );
}

/** One import: its file, how it goes or ended, and what could not be read. */
export function ImportRow({ item: i }: { item: ImportOut }) {
  const running = importing(i);
  return (
    <li>
      <span>
        <b>{i.filename}</b>
        <small className="note">
          {date(i.created_at)} · {megabytes(i.size)}
          {i.kind ? ` · ${t(`import.kind.${i.kind as 'strava' | 'archive' | 'file'}`)}` : ''}
        </small>
        {running && i.total > 0 && <progress max={i.total} value={i.processed} aria-label={i.filename} />}
        <small className="note">
          {t(`import.status.${i.status as 'done'}`)}
          {i.total > 0 &&
            ` · ${t('import.counts', { processed: i.processed, total: i.total, created: i.created, merged: i.merged, skipped: i.skipped, failed: i.failed })}`}
          {i.photos > 0 && ` · ${t('import.photos', { count: i.photos })}`}
        </small>
        {i.error && <small className="warn">{i.error}</small>}
        {i.errors.length > 0 && (
          <details>
            <summary>{t('import.problems', { count: i.failed })}</summary>
            <ul>
              {i.errors.map((e, n) => (
                <li key={n}>
                  <code>{e.file}</code>: {e.error}
                </li>
              ))}
            </ul>
          </details>
        )}
      </span>
      <span className={`badge ${i.status === 'done' ? 'success' : i.status === 'error' ? 'error' : ''}`}>
        {t(`import.status.${i.status as 'done'}`)}
      </span>
    </li>
  );
}

// --- export (OS-411) -------------------------------------------------------------------------------

/** "Export all your data": a ZIP with the original files, photos and JSON, ready for a few days. */
export function ExportData() {
  const queryClient = useQueryClient();
  const exports = useQuery({
    ...exportsQuery(api),
    refetchInterval: (q) =>
      q.state.data?.some((e) => e.status === 'queued' || e.status === 'running') ? 3000 : false,
  });
  const start = useMutation({
    mutationFn: async () => {
      await api.POST('/api/exports');
    },
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: exportsQuery(api).queryKey }),
  });
  const latest: ExportOut | undefined = exports.data?.[0];
  const busy = latest?.status === 'queued' || latest?.status === 'running';
  return (
    <section className="panel">
      <CardTitle>{t('export.title')}</CardTitle>
      <p className="note">{t('export.help')}</p>
      <div className="actions">
        <button type="button" onClick={() => start.mutate()} disabled={busy || start.isPending}>
          {t('export.start')}
        </button>
        {busy && (
          <span className="note" role="status">
            {t('export.preparing')}
          </span>
        )}
        {latest?.status === 'done' && latest.download_url && (
          <a className="button" href={latest.download_url} download>
            {t('export.download', { size: megabytes(latest.size ?? 0) })}
          </a>
        )}
        {latest?.status === 'error' && (
          <span className="warn" role="alert">
            {t('common.error')}
          </span>
        )}
      </div>
      {latest?.expires_at && latest.status === 'done' && (
        <p className="note">{t('export.until', { date: date(latest.expires_at) })}</p>
      )}
    </section>
  );
}
