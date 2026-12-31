import { GOOGLE_G, meQuery, providersQuery, queryKeys, setupStatusQuery, type Me } from '@zankup/core';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router';

import { api } from '../api';
import { t } from '../i18n';
import { MaterialIcon } from '../MaterialIcon';
import { safeNext } from '../next';
import { deviceName } from '../signin/device';
import { CodeForm, ErrorBox } from '../signin/CodeForm';
import { Frame } from '../signin/Frame';
import { assertionJson, passkeysSupported, requestOptions } from '../signin/webauthn';

type Step = { kind: 'password'; notice?: string } | { kind: 'code'; challenge: string };

/** Sign-in (OS-203): a passkey or Google, or the password and then the 6-digit code. */
export function SignIn() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const me = useQuery({ ...meQuery(api), retry: false });
  const [step, setStep] = useState<Step>(() => ({
    kind: 'password',
    notice: params.get('error') === 'google' ? t('signIn.error.google') : undefined,
  }));

  const setup = useQuery({ ...setupStatusQuery(api), retry: false });

  if (me.data) return <Navigate to={safeNext(params.get('next'))} replace />;
  // A brand-new instance has nobody to sign in yet: straight to creating the account.
  if (setup.data?.open) return <Navigate to="/setup" replace />;

  const signedIn = (user: Me) => {
    queryClient.setQueryData(queryKeys.me, user);
    void navigate(safeNext(params.get('next')), { replace: true });
  };

  return (
    <Frame>
      {params.has('deleted') && <p role="status">{t('account.deleted')}</p>}
      {step.kind === 'password' ? (
        <PasswordStep
          notice={step.notice}
          onChallenge={(challenge) => setStep({ kind: 'code', challenge })}
          onSignedIn={signedIn}
        />
      ) : (
        <CodeStep
          challenge={step.challenge}
          onBack={() => setStep({ kind: 'password' })}
          onExpired={() => setStep({ kind: 'password', notice: t('signIn.error.expired') })}
          onSignedIn={signedIn}
        />
      )}
      <Link className="policy" to="/privacy">
        {t('signIn.privacy')}
      </Link>
    </Frame>
  );
}

/** What the API's answer means for the person signing in. Never says which field was wrong. */
function errorFor(response: Response | undefined): string {
  if (!response) return t('signIn.error.network');
  if (response.status === 403) return t('signIn.error.noTotp');
  if (response.status === 429)
    return t('signIn.error.tooMany', { seconds: response.headers.get('Retry-After') ?? '30' });
  return t('signIn.error.wrong');
}

function PasswordStep({
  notice,
  onChallenge,
  onSignedIn,
}: {
  notice?: string;
  onChallenge: (challenge: string) => void;
  onSignedIn: (user: Me) => void;
}) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [remember, setRemember] = useState(true);
  const [error, setError] = useState(notice ?? '');
  const [busy, setBusy] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!/^\S+@\S+\.\S+$/.test(email)) return setError(t('signIn.error.invalidEmail'));
    if (!password) return setError(t('signIn.error.noPassword'));
    setError('');
    setBusy(true);
    try {
      const { data, response } = await api.POST('/api/auth/login', {
        body: { email, password, remember, client: 'web', device_name: deviceName() },
      });
      if (data) onChallenge(data.challenge);
      else setError(errorFor(response));
    } catch {
      setError(errorFor(undefined));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <h1>{t('signIn.welcome')}</h1>
      <ErrorBox message={error} />
      {/* The passkey first, the quickest and the main button; Google next. The "or" goes when neither is
          offered, and then the e-mail's button is the main one. */}
      <div className="quick main">
        <PasskeyButton remember={remember} onSignedIn={onSignedIn} onError={setError} />
        <GoogleButton />
        <DevLoginButton onSignedIn={onSignedIn} onError={setError} />
      </div>
      <div className="or">{t('access.or')}</div>
      <form onSubmit={(e) => void submit(e)} noValidate>
        <label className="fld">
          {t('signIn.email')}
          <input
            type="email"
            autoComplete="username"
            autoFocus
            value={email}
            onChange={(e) => setEmail(e.target.value.trim())}
            placeholder="you@example.com"
          />
        </label>
        <label className="fld">
          {t('signIn.password')}
          <span className="pw">
            <input
              type={show ? 'text' : 'password'}
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
            <button
              type="button"
              aria-label={show ? t('signIn.hidePassword') : t('signIn.showPassword')}
              aria-pressed={show}
              onClick={() => setShow((v) => !v)}
            >
              <MaterialIcon name={show ? 'visibility_off' : 'visibility'} />
            </button>
          </span>
        </label>
        <div className="lrow">
          <label>
            <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
            {t('signIn.remember')}
          </label>
          <Link to="/forgot">{t('signIn.forgot')}</Link>
        </div>
        <button className="block" type="submit" disabled={busy}>
          {busy ? <span className="spin" aria-label={t('common.loading')} /> : t('signIn.submit')}
        </button>
      </form>
    </>
  );
}

function PasskeyButton({
  remember,
  onSignedIn,
  onError,
}: {
  remember: boolean;
  onSignedIn: (user: Me) => void;
  onError: (message: string) => void;
}) {
  const [waiting, setWaiting] = useState(false);
  if (!passkeysSupported()) return null;

  const start = async () => {
    onError('');
    setWaiting(true);
    try {
      const options = await api.POST('/api/auth/passkeys/login/options');
      if (!options.data) return onError(errorFor(options.response));
      const credential = (await navigator.credentials.get({
        publicKey: requestOptions(options.data.options),
      })) as PublicKeyCredential | null;
      if (!credential) return;
      const result = await api.POST('/api/auth/passkeys/login', {
        body: { credential: assertionJson(credential), remember, client: 'web', device_name: deviceName() },
      });
      if (result.data && 'email' in result.data) onSignedIn(result.data);
      else onError(result.response.status === 429 ? errorFor(result.response) : t('signIn.error.passkey'));
    } catch (error) {
      // Cancelling the browser's passkey sheet is not an error worth showing.
      if (!(error instanceof DOMException && error.name === 'NotAllowedError'))
        onError(t('signIn.error.passkey'));
    } finally {
      setWaiting(false);
    }
  };

  return (
    <button type="button" className="block" onClick={() => void start()} disabled={waiting}>
      <MaterialIcon name="passkey" />
      {waiting ? t('signIn.passkeyWaiting') : t('signIn.passkey')}
    </button>
  );
}

/** Development only: one click as the instance's first user, when the API has DEV_LOGIN on. */
function DevLoginButton({
  onSignedIn,
  onError,
}: {
  onSignedIn: (user: Me) => void;
  onError: (message: string) => void;
}) {
  const providers = useQuery({ ...providersQuery(api), retry: false });
  const [busy, setBusy] = useState(false);
  if (!providers.data?.dev_login) return null;

  const start = async () => {
    onError('');
    setBusy(true);
    try {
      const result = await api.POST('/api/auth/dev-login');
      if (result.data) onSignedIn(result.data);
      else onError(t('signIn.error.dev'));
    } catch {
      onError(t('signIn.error.dev'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <button type="button" className="block" onClick={() => void start()} disabled={busy}>
      {t('signIn.dev')}
    </button>
  );
}

/** "Continue with Google" (OS-220), when this instance has its own Google OAuth client. */
function GoogleButton() {
  const providers = useQuery({ ...providersQuery(api), retry: false });
  const [params] = useSearchParams();
  if (!providers.data?.google) return null;
  const next = safeNext(params.get('next'));
  return (
    <a className="button block" href={`/api/auth/google/start?mode=login&next=${encodeURIComponent(next)}`}>
      <svg viewBox={`0 0 ${GOOGLE_G.size} ${GOOGLE_G.size}`} width="18" height="18" aria-hidden="true">
        <path d={GOOGLE_G.d} fill="currentColor" />
      </svg>
      {t('signIn.google')}
    </a>
  );
}

function CodeStep({
  challenge,
  onBack,
  onExpired,
  onSignedIn,
}: {
  challenge: string;
  onBack: () => void;
  onExpired: () => void;
  onSignedIn: (user: Me) => void;
}) {
  const [recovery, setRecovery] = useState(false);
  const verify = async (code: string): Promise<string | null> => {
    try {
      const { data, response } = await api.POST('/api/auth/login/totp', { body: { challenge, code } });
      if (data && 'email' in data) {
        onSignedIn(data);
        return null;
      }
      if (response.status === 401 && isExpired(challenge)) {
        onExpired();
        return null;
      }
      return errorFor(response);
    } catch {
      return errorFor(undefined);
    }
  };

  return (
    <>
      <h1>{t('access.codeTitle')}</h1>
      <p className="sub">{t(recovery ? 'access.recoverySub' : 'access.codeSub')}</p>
      {recovery ? (
        <RecoveryForm onCode={verify} />
      ) : (
        <CodeForm submitLabel={t('signIn.submit')} onCode={verify} />
      )}
      <div className="lways">
        <button type="button" className="link" onClick={() => setRecovery(!recovery)}>
          {t(recovery ? 'access.useApp' : 'access.useRecovery')}
        </button>
        <button type="button" className="link" onClick={onBack}>
          {t('access.back')}
        </button>
      </div>
    </>
  );
}

/** Without the phone: one of the recovery codes kept when the account was made. */
function RecoveryForm({ onCode }: { onCode: (code: string) => Promise<string | null> }) {
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!code.trim()) return setError(t('access.noRecovery'));
    setError('');
    setBusy(true);
    const problem = await onCode(code.trim());
    setBusy(false);
    if (problem) setError(problem);
  };
  return (
    <>
      <ErrorBox message={error} />
      <form onSubmit={(e) => void submit(e)} noValidate>
        <label className="fld">
          {t('access.recoveryCode')}
          <input
            value={code}
            onChange={(e) => setCode(e.target.value)}
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            autoFocus
          />
        </label>
        <button className="primary block" type="submit" disabled={busy}>
          {busy ? <span className="spin" aria-label={t('common.loading')} /> : t('signIn.submit')}
        </button>
      </form>
    </>
  );
}

/** The challenge is a JWT valid for 5 minutes: past its expiry, the password has to be entered again. */
function isExpired(challenge: string): boolean {
  try {
    const part = challenge.split('.')[1] ?? '';
    const payload = JSON.parse(atob(part.replace(/-/g, '+').replace(/_/g, '/'))) as { exp?: number };
    return typeof payload.exp === 'number' && payload.exp * 1000 < Date.now();
  } catch {
    return false;
  }
}
