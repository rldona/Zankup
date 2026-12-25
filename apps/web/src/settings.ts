import { meQuery, settingsQuery, type Preferences } from '@zankup/core';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { api } from './api';

type Changes = Partial<
  Pick<
    Preferences,
    | 'language'
    | 'units'
    | 'hr_max'
    | 'hr_rest'
    | 'zone_model'
    | 'lthr'
    | 'ftp'
    | 'privacy_zones'
    | 'notifications'
    | 'ai'
  >
>;

/** Whether this is the instance's admin (OS-802): only they get its settings and service keys. */
export const useIsAdmin = () => useQuery(meQuery(api)).data?.is_admin === true;

/** Saves some preferences and keeps the cached copy in step, so every screen sees them at once. */
export function useSaveSettings() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (changes: Changes) => {
      const { data, error } = await api.PATCH('/api/settings', { body: changes });
      if (!data) throw new Error(String((error as { detail?: unknown } | undefined)?.detail ?? 'error'));
      return data;
    },
    onSuccess: (data) => queryClient.setQueryData(settingsQuery(api).queryKey, data),
  });
}
