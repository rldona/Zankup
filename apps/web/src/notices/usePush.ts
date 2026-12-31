import { settingsQuery, type NotificationPrefs } from '@zankup/core';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';

import { api } from '../api';
import { disablePush, enablePush, pushState, type PushState } from '../push';
import { useSaveSettings } from '../settings';

/** What a push notification can be about, in the order they are offered. */
export const PUSH_KINDS = [
  'activity',
  'record',
  'estimate',
  'weekly',
  'import',
  'sync_error',
  'garmin_key',
  'health_reauth',
] as const satisfies readonly (keyof NotificationPrefs)[];

/** Push in this browser (OS-401): on or off, and a test. */
export function usePush() {
  const [state, setState] = useState<PushState | null>(null);
  useEffect(() => {
    void pushState().then(setState);
  }, []);
  const toggle = useMutation({
    mutationFn: async () => (state === 'on' ? disablePush() : enablePush()),
    onSuccess: setState,
  });
  const test = useMutation({
    mutationFn: async () => {
      const { error } = await api.POST('/api/notifications/test');
      if (error) throw new Error('test');
    },
  });
  return { state, toggle, test };
}

/** Which kinds arrive (OS-402), for every device of the account. */
export function usePushKinds() {
  const settings = useQuery(settingsQuery(api));
  const save = useSaveSettings();
  // While one is being saved, it already shows: another changed meanwhile goes on top of it.
  const saving = save.isPending ? save.variables.notifications : undefined;
  const prefs = saving ?? settings.data?.notifications;
  const set = (kind: (typeof PUSH_KINDS)[number], on: boolean) => {
    if (prefs) save.mutate({ notifications: { ...prefs, [kind]: on } });
  };
  return { prefs, set, failed: save.isError };
}
