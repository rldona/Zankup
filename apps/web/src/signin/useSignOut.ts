import { useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router';

import { api } from '../api';
import { forgetOfflineData } from '../offline';

/** Closes the session and forgets what this browser kept of it. */
export function useSignOut() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  return async () => {
    await api.POST('/api/auth/logout');
    queryClient.clear();
    await forgetOfflineData();
    void navigate('/sign-in', { replace: true });
  };
}
