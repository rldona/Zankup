import { queryKeys, welcomeQuery, type Welcome } from '@zankup/core';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';

import { api } from '../api';

const complete = (s: Welcome) => s.activities && !!s.health && !!s.goal && !s.missing.length;

/**
 * What the account already has (`GET /api/welcome`): Home's first steps (OS-810) and which sections still
 * show sample data (OS-809). While something is on its way it is asked again, so both change by
 * themselves; the page's own data is fetched again when the first activity arrives.
 */
export function useWelcomeState(): Welcome | undefined {
  const queryClient = useQueryClient();
  const { data } = useQuery({
    ...welcomeQuery(api),
    retry: false,
    // What was just done elsewhere shows on coming back; an account with everything is not asked again.
    staleTime: ({ state: { data: s } }) => (s && complete(s) ? Infinity : 0),
    refetchInterval: ({ state: { data: s } }) =>
      !s || s.activities ? false : s.importing ? 5_000 : s.garmin ? 30_000 : false,
  });

  const had = useRef(data?.activities);
  useEffect(() => {
    if (had.current === false && data?.activities)
      void queryClient.invalidateQueries({ predicate: (q) => q.queryKey[0] !== queryKeys.welcome[0] });
    had.current = data?.activities;
  }, [data?.activities, queryClient]);
  return data;
}
