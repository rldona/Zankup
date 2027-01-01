import { ApiError, meQuery } from '@zankup/core';
import { useQuery } from '@tanstack/react-query';
import { Navigate, Outlet, useLocation } from 'react-router';

import { api } from '../api';
import { Failed } from '../empty/Failed';
import { Lone } from '../empty/Lone';
import { PageSkeleton } from '../Skeleton';

/** Renders the signed-in part of the app, or sends to /sign-in (keeping where you wanted to go). */
export function RequireSession() {
  const location = useLocation();
  const me = useQuery(meQuery(api));
  const signedOut = me.data === null || (me.error instanceof ApiError && me.error.status === 401);

  if (signedOut) {
    const next = location.pathname + location.search;
    return <Navigate to={`/sign-in${next === '/' ? '' : `?next=${encodeURIComponent(next)}`}`} replace />;
  }
  // Who is signed in is kept on the device (OS-211): the app draws from it at once while the session
  // is checked in the background (OS-1013), even if that check fails for now.
  if (me.data) return <Outlet />;
  if (me.isPending) return <PageSkeleton />;
  if (me.isError)
    return (
      <Lone>
        <Failed retry={() => void me.refetch()} busy={me.isFetching} />
      </Lone>
    );
  return <Outlet />;
}
