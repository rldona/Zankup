import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import { api } from '../api';
import { locale, t } from '../i18n';
import { MaterialIcon } from '../MaterialIcon';
import './empty.css';

/** When the latest thing on this device arrived, with its day unless it is today. */
function latestAt(times: number[]): string | null {
  const at = new Date(Math.max(0, ...times));
  if (!at.getTime()) return null;
  const time = at.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' });
  if (at.toDateString() === new Date().toDateString()) return t('offline.at', { time });
  return t('offline.on', { date: at.toLocaleDateString(locale, { day: 'numeric', month: 'long' }), time });
}

/**
 * Without a connection (OS-211): from when what shows is, and what has to wait. The browser can be wrong
 * about being offline, so trying again asks the server itself; `onBack` when it answers.
 */
export function Offline({ onBack }: { onBack: () => void }) {
  const queryClient = useQueryClient();
  const [state, setState] = useState<'idle' | 'trying' | 'still'>('idle');
  const [at] = useState(() =>
    latestAt(
      queryClient
        .getQueryCache()
        .getAll()
        .map((q) => q.state.dataUpdatedAt),
    ),
  );
  const retry = async () => {
    setState('trying');
    try {
      await api.GET('/api/auth/me');
    } catch {
      setState('still');
      return;
    }
    onBack();
    void queryClient.invalidateQueries();
  };
  return (
    <div className="offlinebar">
      <div className="wrap">
        <MaterialIcon name="cloud_off" />
        <p role="status">
          <b>{t(state === 'still' ? 'offline.still' : 'offline.title')}</b> {at} {t('offline.waits')}
        </p>
        <button type="button" onClick={() => void retry()} disabled={state === 'trying'}>
          {t(state === 'trying' ? 'offline.trying' : 'common.retry')}
        </button>
      </div>
    </div>
  );
}
