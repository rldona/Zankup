import {
  exportsQuery,
  importsQuery,
  queryKeys,
  type ExportOut,
  type ImportOut,
  type NewImport,
} from '@zankup/core';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';

import { api } from '../api';
import { locale, t } from '../i18n';
import { CompareWithStrava } from '../stats/Compare';
import { CardTitle } from '../ui';

const date = (iso: string) => new Date(iso).toLocaleDateString(locale, { dateStyle: 'medium' });
const megabytes = (bytes: number) =>
  `${(bytes / 1024 / 1024).toLocaleString(locale, { maximumFractionDigits: 1 })} MB`;

// --- import (OS-404, OS-406) -----------------------------------------------------------------------

type Progress = { name: string; sent: number; size: number } | null;

async function uploadFile(file: File, onProgress: (sent: number) => void): Promise<ImportOut> {
  const { data, error } = await api.POST('/api/imports', { body: { filename: file.name, size: file.size } });
  if (!data || error) throw new Error((error as { detail?: string } | undefined)?.detail ?? 'error');
  const created = data as NewImport;
  const { url, token, part_size } = created.upload;
  const parts = Math.ceil(file.size / part_size);
  for (let index = 0; index < parts; index++) {
    const body = file.slice(index * part_size, Math.min(file.size, (index + 1) * part_size));
    let attempt = 0;
    for (;;) {
      try {
        const response = await fetch(`${url}/${index}?token=${encodeURIComponent(token)}`, {
          method: 'PUT',
          body,
          headers: { 'Content-Type': 'application/octet-stream' },
          credentials: 'omit',
        });
        if (!response.ok) throw new Error(String(response.status));
        break;
      } catch (failure) {
        if (++attempt >= 3) throw failure;
        await new Promise((r) => setTimeout(r, 1000 * attempt));
      }
    }
    onProgress(Math.min(file.size, (index + 1) * part_size));
  }
  const finished = await api.POST('/api/imports/{import_id}/finish', {
    params: { path: { import_id: created.import.id } },
  });
  if (!finished.data) throw new Error('finish');
  return finished.data;
}

/** Choosing the files to import and following their upload (also in the Welcome, OS-808). */
export function ImportFiles() {
  const queryClient = useQueryClient();
  const input = useRef<HTMLInputElement>(null);
  const [progress, setProgress] = useState<Progress>(null);
  const upload = useMutation({
    mutationFn: async (files: File[]) => {
      for (const file of files) {
        setProgress({ name: file.name, sent: 0, size: file.size });
        await uploadFile(file, (sent) => setProgress({ name: file.name, sent, size: file.size }));
        void queryClient.invalidateQueries({ queryKey: importsQuery(api).queryKey });
      }
    },
    onSettled: () => {
      setProgress(null);
      void queryClient.invalidateQueries({ queryKey: importsQuery(api).queryKey });
      void queryClient.invalidateQueries({ queryKey: queryKeys.welcome });
      void queryClient.invalidateQueries({ queryKey: ['activities'] });
    },
  });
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
          accept=".zip,.fit,.tcx,.gpx,.gz,application/zip"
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
  const imports = useQuery({
    ...importsQuery(api),
    refetchInterval: (q) =>
      q.state.data?.some((i) => i.status === 'queued' || i.status === 'running') ? 3000 : false,
  });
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

/**
 * Upload FIT, TCX, GPX or ZIP files, a Garmin export or a Strava export, and follow the imports; after a
 * Strava export, how Zankup's metrics compare with its.
 */
export function Import() {
  return (
    <section className="page">
      <h1>{t('import.title')}</h1>
      <div className="panel">
        <p className="note">{t('import.help')}</p>
        <ul className="note bullets">
          <li>{t('import.strava')}</li>
          <li>{t('import.garmin')}</li>
          <li>{t('import.files')}</li>
        </ul>
        <ImportFiles />
      </div>
      <section className="panel">
        <CardTitle>{t('import.history')}</CardTitle>
        <ImportList />
      </section>
      {/* Once a Strava export is in: how close Zankup's metrics are to Strava's (from Stats, #318). */}
      <CompareWithStrava />
    </section>
  );
}

function ImportRow({ item: i }: { item: ImportOut }) {
  const running = i.status === 'queued' || i.status === 'running';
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
