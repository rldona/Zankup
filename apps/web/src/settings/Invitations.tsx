import { invitationsQuery, type InvitationCreated } from '@zankup/core';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';

import { api } from '../api';
import { locale, t } from '../i18n';
import { CardTitle } from '../ui';

const day = (iso: string) =>
  new Date(iso).toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric' });

type Invitation = InvitationCreated['invitation'];

function state(row: Invitation): string {
  if (row.status === 'expired') return t('invitations.expired');
  if (row.status === 'pending') return t('invitations.pending', { date: day(row.expires_at) });
  return row.account ? t('invitations.used', { email: row.account }) : t('invitations.usedGone');
}

/** The admin's links for others to open an account (OS-804): make one (shown once), list, withdraw. */
export function Invitations() {
  const queryClient = useQueryClient();
  const invitations = useQuery(invitationsQuery(api));
  const [note, setNote] = useState('');
  const [created, setCreated] = useState<InvitationCreated | null>(null);
  const [copied, setCopied] = useState(false);
  const refresh = () => queryClient.invalidateQueries({ queryKey: invitationsQuery(api).queryKey });
  const create = useMutation({
    mutationFn: async () => {
      const { data } = await api.POST('/api/invitations', { body: { note: note.trim() || null } });
      if (!data) throw new Error('create');
      return data;
    },
    onSuccess: (data) => {
      setCreated(data);
      setCopied(false);
      setNote('');
      void refresh();
    },
  });
  const withdraw = useMutation({
    mutationFn: async (id: number) => {
      const { response } = await api.DELETE('/api/invitations/{invitation_id}', {
        params: { path: { invitation_id: id } },
      });
      if (!response.ok && response.status !== 404) throw new Error('withdraw');
      return id;
    },
    onSuccess: (id) => {
      if (created?.invitation.id === id) setCreated(null);
      void refresh();
    },
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    create.mutate();
  };
  return (
    <section className="panel">
      <CardTitle id="invitations">{t('invitations.title')}</CardTitle>
      <p className="note">{t('invitations.help')}</p>
      <form className="fields inline" onSubmit={submit}>
        <label className="field">
          <span>
            <b>{t('invitations.note')}</b>
          </span>
          <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={120} />
        </label>
        <div className="actions">
          <button type="submit" className="primary" disabled={create.isPending}>
            {t('invitations.create')}
          </button>
          {(create.isError || withdraw.isError) && (
            <span className="note" role="alert">
              {t('common.error')}
            </span>
          )}
        </div>
      </form>
      {created && (
        <>
          <p className="note" role="status">
            {t('invitations.created')}
          </p>
          <div className="sharelink">
            <input
              readOnly
              value={created.url}
              aria-label={t('invitations.link')}
              onFocus={(e) => e.currentTarget.select()}
            />
            <button
              type="button"
              onClick={() => void navigator.clipboard?.writeText(created.url).then(() => setCopied(true))}
            >
              {copied ? t('common.copied') : t('common.copy')}
            </button>
          </div>
        </>
      )}
      {invitations.data?.length === 0 && <p className="note">{t('invitations.none')}</p>}
      {invitations.data && invitations.data.length > 0 && (
        <ul className="rows">
          {invitations.data.map((row) => (
            <li key={row.id}>
              <span>
                <b>{row.note ?? t('invitations.unnamed')}</b>
                <small className="note">{state(row)}</small>
              </span>
              <button
                type="button"
                className="link"
                disabled={withdraw.isPending}
                onClick={() =>
                  (row.status !== 'pending' || window.confirm(t('invitations.withdrawConfirm'))) &&
                  withdraw.mutate(row.id)
                }
              >
                {row.status === 'pending' ? t('invitations.withdraw') : t('invitations.remove')}
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
