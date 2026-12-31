import { importsQuery, queryKeys, type ImportOut, type NewImport } from '@zankup/core';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import { api } from '../api';
import { locale } from '../i18n';

/** What the file picker offers. */
export const ACCEPTED = '.zip,.fit,.tcx,.gpx,.gz,application/zip';

export const megabytes = (bytes: number) =>
  `${(bytes / 1024 / 1024).toLocaleString(locale, { maximumFractionDigits: 1 })} MB`;

/** Waiting its turn or being read. */
export const importing = (i: ImportOut) => i.status === 'queued' || i.status === 'running';

/** The imports so far, newest first, followed while one is waiting or running. */
export function useImports() {
  return useQuery({
    ...importsQuery(api),
    refetchInterval: (q) => (q.state.data?.some(importing) ? 3000 : false),
  });
}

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

/** Sends files one after another, in parts, and says how far the current one is. */
export function useUpload() {
  const queryClient = useQueryClient();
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
  return { upload, progress };
}
