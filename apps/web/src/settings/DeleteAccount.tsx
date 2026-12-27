import type { Me } from '@zankup/core';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router';

import { api } from '../api';
import { t } from '../i18n';
import { forgetOfflineData } from '../offline';
import { CardTitle } from '../ui';

function problem(response: Response): string {
  if (response.status === 400) return t('account.deleteWrongPassword');
  if (response.status === 403) return t('account.deleteSignInAgain');
  if (response.status === 409) return t('account.deleteBusy');
  if (response.status === 429)
    return t('signIn.error.tooMany', { seconds: response.headers.get('Retry-After') ?? '30' });
  return t('common.error');
}

/**
 * Deleting your account and everything in it (OS-812): the address typed to confirm, and the password or,
 * without one, a session just started. Not for the admin, whose account the instance runs with.
 */
export function DeleteAccount({ me }: { me: Me }) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const remove = useMutation({
    mutationFn: async () => {
      const { response } = await api.POST('/api/account/delete', {
        body: { email: email.trim(), password: password || null },
      });
      if (!response.ok) throw new Error(problem(response));
    },
    onSuccess: async () => {
      queryClient.clear();
      await forgetOfflineData();
      void navigate('/sign-in?deleted=1', { replace: true });
    },
  });
  const matches = email.trim().toLowerCase() === me.email.toLowerCase();
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (matches) remove.mutate();
  };
  return (
    <section className="panel">
      <CardTitle id="delete-account">{t('account.deleteTitle')}</CardTitle>
      <p className="note">{t('account.deleteHelp')}</p>
      <p>
        <Link to="/settings/data">{t('account.deleteExportFirst')}</Link>
      </p>
      {!open ? (
        <button type="button" onClick={() => setOpen(true)}>
          {t('account.deleteStart')}
        </button>
      ) : (
        <form onSubmit={submit}>
          <div className="fields">
            <label className="field">
              <b>{t('account.deleteEmail', { email: me.email })}</b>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                autoComplete="off"
                required
              />
            </label>
            {me.has_password && (
              <label className="field">
                <b>{t('signIn.password')}</b>
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete="current-password"
                  required
                />
              </label>
            )}
          </div>
          {remove.isError && (
            <p className="warn" role="alert">
              {remove.error.message}
            </p>
          )}
          <div className="actions">
            <button type="button" onClick={() => setOpen(false)} disabled={remove.isPending}>
              {t('common.cancel')}
            </button>
            <button type="submit" className="danger" disabled={!matches || remove.isPending}>
              {t('account.deleteConfirm')}
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
