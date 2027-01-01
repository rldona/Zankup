import { useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router';

import { api } from '../api';
import { t } from '../i18n';
import { ErrorBox } from '../signin/CodeForm';
import { Frame } from '../signin/Frame';
import { NewPassword } from '../signin/Password';

/** "Forgot it?" (OS-222): ask for a link by e-mail. The answer never says whether the account exists. */
export function ForgotPassword() {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!/^\S+@\S+\.\S+$/.test(email)) return setError(t('signIn.error.invalidEmail'));
    setBusy(true);
    setError('');
    try {
      const { response } = await api.POST('/api/auth/password/forgot', { body: { email } });
      if (response.status === 429)
        setError(t('signIn.error.tooMany', { seconds: response.headers.get('Retry-After') ?? '60' }));
      else setSent(true);
    } catch {
      setError(t('signIn.error.network'));
    } finally {
      setBusy(false);
    }
  };

  if (sent)
    return (
      <Frame>
        <div role="status">
          <h1>{t('access.sentTitle')}</h1>
          <p className="sub">{t('access.sentSub', { email })}</p>
        </div>
        <Link className="button primary block" to="/sign-in">
          {t('recover.back')}
        </Link>
        <button type="button" className="link" onClick={() => setSent(false)}>
          {t('access.otherEmail')}
        </button>
      </Frame>
    );
  return (
    <Frame>
      <h1>{t('recover.title')}</h1>
      <p className="sub">{t('access.forgotSub')}</p>
      <ErrorBox message={error} />
      <form onSubmit={(e) => void submit(e)} noValidate>
        <label className="fld">
          {t('signIn.email')}
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value.trim())}
            autoComplete="username"
            autoFocus
          />
        </label>
        <button className="primary block" type="submit" disabled={busy}>
          {t('recover.send')}
        </button>
      </form>
      <Link className="lback" to="/sign-in">
        {t('recover.back')}
      </Link>
    </Frame>
  );
}

/** The link from the e-mail: a new password plus a code from the app or a recovery code. */
export function ResetPassword() {
  const [params] = useSearchParams();
  const token = params.get('token') ?? '';
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [state, setState] = useState<'form' | 'done' | 'gone'>(token ? 'form' : 'gone');

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (password.length < 12) return setError(t('setup.error.short'));
    if (code.trim().length < 6) return setError(t('reset.error.noCode'));
    setBusy(true);
    setError('');
    try {
      const { response, error: problem } = await api.POST('/api/auth/password/reset', {
        body: { token, password, code: code.trim() },
      });
      const detail = (problem as { detail?: unknown } | undefined)?.detail;
      if (response.ok) setState('done');
      else if (response.status === 400) setState('gone');
      else if (response.status === 401) setError(t('reset.error.code'));
      else if (response.status === 429)
        setError(t('signIn.error.tooMany', { seconds: response.headers.get('Retry-After') ?? '30' }));
      else if (typeof detail === 'string' && detail.includes('breaches')) setError(t('access.error.pwned'));
      else setError(typeof detail === 'string' ? detail : t('common.error'));
    } catch {
      setError(t('signIn.error.network'));
    } finally {
      setBusy(false);
    }
  };

  if (state === 'done')
    return (
      <Frame>
        <div role="status">
          <h1>{t('reset.doneTitle')}</h1>
          <p className="sub">{t('reset.doneSub')}</p>
        </div>
        <Link className="button primary block" to="/sign-in">
          {t('signIn.submit')}
        </Link>
      </Frame>
    );
  if (state === 'gone')
    return (
      <Frame>
        <div role="status">
          <h1>{t('reset.goneTitle')}</h1>
          <p className="sub">{t('reset.goneSub')}</p>
        </div>
        <Link className="button primary block" to="/forgot">
          {t('reset.another')}
        </Link>
        <Link className="lback" to="/sign-in">
          {t('recover.back')}
        </Link>
      </Frame>
    );
  return (
    <Frame>
      <h1>{t('reset.title')}</h1>
      <p className="sub">{t('reset.sub')}</p>
      <ErrorBox message={error} />
      <form onSubmit={(e) => void submit(e)} noValidate>
        <NewPassword label={t('reset.password')} value={password} onChange={setPassword} autoFocus />
        <label className="fld">
          {t('reset.code')}
          <input
            value={code}
            onChange={(e) => setCode(e.target.value)}
            autoComplete="one-time-code"
            autoCapitalize="none"
            spellCheck={false}
          />
        </label>
        <button className="primary block" type="submit" disabled={busy}>
          {busy ? <span className="spin" aria-label={t('common.loading')} /> : t('reset.save')}
        </button>
      </form>
      <Link className="lback" to="/sign-in">
        {t('recover.back')}
      </Link>
    </Frame>
  );
}
