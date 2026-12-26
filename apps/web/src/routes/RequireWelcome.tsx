import { meQuery } from '@zankup/core';
import { useQuery } from '@tanstack/react-query';
import { Navigate, Outlet, useLocation } from 'react-router';

import { api } from '../api';

/**
 * Sends a new account to the Welcome (OS-808) before the rest of the app. Its own account page stays
 * open: signing out, exporting and deleting the account never wait for the Welcome.
 */
export function RequireWelcome() {
  const { pathname, search } = useLocation();
  const me = useQuery(meQuery(api));
  if (me.data?.welcomed !== false || pathname === '/settings/account' || pathname === '/settings/data')
    return <Outlet />;
  // Google Health's sign-in comes back to `/settings?health=…`: the Welcome says how it went.
  const health = new URLSearchParams(search).get('health');
  return <Navigate to={health ? `/welcome?health=${encodeURIComponent(health)}` : '/welcome'} replace />;
}
