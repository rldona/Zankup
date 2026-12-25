import { meQuery, settingsQuery, type Preferences } from '@zankup/core';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { useApi } from '../auth';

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

/** Whether this is the instance's admin (OS-802): only they get its settings. */
export function useIsAdmin(): boolean {
  return useAdminRole() === true;
}

/** The same, undefined until it is known: to show something only to the others. */
export function useAdminRole(): boolean | undefined {
  return useQuery(meQuery(useApi())).data?.is_admin;
}

/** Saves some preferences and keeps the cached copy in step, so every screen sees them at once. */
export function useSaveSettings() {
  const api = useApi();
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

/** "160" → 160, "" → null. */
export const numberOrNull = (value: string): number | null => (value.trim() ? Number(value) : null);
