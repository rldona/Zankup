import type { ServiceKey } from '@zankup/core';
import { useState, type FormEvent, type ReactNode } from 'react';

import { t } from '../i18n';
import { MaterialIcon } from '../MaterialIcon';
import { useServiceKey } from '../settings/useServiceKey';
import '../signin/access.css';
import { ErrorBox } from '../signin/CodeForm';
import './welcome.css';

/** A link to a service's own page, in another tab. */
export const Out = ({ href, children }: { href: string; children: ReactNode }) => (
  <a className="golink" href={href} target="_blank" rel="noreferrer">
    {children}
    <MaterialIcon name="chevron_right" />
  </a>
);

/** A service's key: written once, tried by the server and never shown again. */
export function KeyForm({
  name,
  label,
  submit,
  onSaved,
}: {
  name: ServiceKey['name'];
  label: string;
  submit: string;
  onSaved?: () => void;
}) {
  const { save } = useServiceKey(name);
  const [value, setValue] = useState('');
  const [expires, setExpires] = useState('');
  const [short, setShort] = useState(false);
  const send = (event: FormEvent) => {
    event.preventDefault();
    setShort(value.trim().length < 8);
    if (value.trim().length >= 8) save.mutate({ value, expires }, { onSuccess: onSaved });
  };
  return (
    <form className="welcomekey" onSubmit={send} noValidate>
      <ErrorBox message={short ? t('welcome.key.short') : (save.error?.message ?? '')} />
      <div className={name === 'garmin' ? 'withdate' : undefined}>
        <label className="fld">
          {label}
          <input
            type="password"
            autoComplete="off"
            spellCheck={false}
            value={value}
            onChange={(e) => setValue(e.target.value)}
          />
        </label>
        {name === 'garmin' && (
          <label className="fld">
            {t('keys.expiresOn')}
            <input type="date" value={expires} onChange={(e) => setExpires(e.target.value)} />
          </label>
        )}
      </div>
      <button type="submit" className="primary" disabled={save.isPending}>
        <MaterialIcon name="key" />
        {save.isPending ? t('keys.checking') : submit}
      </button>
      <p className="soft">{t('welcome.key.note')}</p>
    </form>
  );
}
