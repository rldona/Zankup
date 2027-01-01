import { keysQuery, queryKeys, type ServiceKey } from '@zankup/core';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { api } from '../api';
import { t } from '../i18n';

/**
 * One of the service keys: whether it is set, saving a new one (the server tries it first and never
 * sends it back) and removing it. Each person has their own (OS-803).
 */
export function useServiceKey(name: ServiceKey['name']) {
  const queryClient = useQueryClient();
  const keys = useQuery(keysQuery(api));
  const refresh = (data: ServiceKey) => {
    queryClient.setQueryData(keysQuery(api).queryKey, (list: ServiceKey[] | undefined) =>
      (list ?? []).map((k) => (k.name === data.name ? data : k)),
    );
    void queryClient.invalidateQueries({ queryKey: queryKeys.sources });
    void queryClient.invalidateQueries({ queryKey: ['ai'] });
    void queryClient.invalidateQueries({ queryKey: queryKeys.welcome });
  };
  const save = useMutation({
    mutationFn: async ({ value, expires }: { value: string; expires: string }) => {
      const { data, error } = await api.PUT('/api/keys/{name}', {
        params: { path: { name } },
        body: { value: value.trim(), expires_on: expires || null },
      });
      if (!data)
        throw new Error(String((error as { detail?: unknown } | undefined)?.detail ?? t('common.error')));
      return data;
    },
    onSuccess: refresh,
  });
  const remove = useMutation({
    mutationFn: async () => {
      const { data } = await api.DELETE('/api/keys/{name}', { params: { path: { name } } });
      if (!data) throw new Error(t('common.error'));
      return data;
    },
    onSuccess: refresh,
  });
  return { key: keys.data?.find((k) => k.name === name), save, remove };
}
