import { GOOGLE_G, meQuery, queryKeys, type Me } from '@zankup/core';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router';

import { api } from '../api';
import { locale, t } from '../i18n';
import { CodeForm, ErrorBox } from '../signin/CodeForm';
import { deviceName } from '../signin/device';
import { attestationJson, creationOptions, passkeysSupported } from '../signin/webauthn';
import { NewPassword, Recovery, SignUpFrame, TotpKey } from './Setup';

type Started = { email: string; emailCode: boolean };
type Step =
  | { kind: 'details'; notice?: string }
  | { kind: 'totp'; started: Started; secret: string; qrSvg: string }
  | { kind: 'passkey'; started: Started; options: Record<string, unknown> }
  | { kind: 'recovery'; codes: string[] }
  | { kind: 'done' }
  | { kind: 'gone' };

const STORED = 'zankup.invitation';

/**
 * The invitation: after the `#` of its link, which browsers never send to a server. Kept for this tab,
 * since coming back from Google loses it.
 */
function invitationToken(hash: string): string {
  try {
    if (hash.length > 1) sessionStorage.setItem(STORED, hash.slice(1));
    return sessionStorage.getItem(STORED) ?? '';
  } catch {
    return hash.slice(1); // storage is blocked
  }
}

function forgetInvitation() {
  try {
    sessionStorage.removeItem(STORED);
  } catch {
    // nothing was kept
  }
}

const detailOf = (problem: unknown): string => {
  const detail = (problem as { detail?: unknown } | undefined)?.detail;
  return typeof detail === 'string' ? detail : '';
};

const tooMany = (response: Response) =>
  t('signIn.error.tooMany', { seconds: response.headers.get('Retry-After') ?? '30' });

/** Opening an account with the admin's invitation (OS-804): a password, a passkey or Google. */
export function Invite() {
  const { hash } = useLocation();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const me = useQuery({ ...meQuery(api), retry: false });
  const [token] = useState(() => invitationToken(hash));
  const back = params.get('error');
  const [step, setStep] = useState<Step>(() => {
    if (params.has('done')) return { kind: 'done' }; // from Google, with the account open
    if (back === 'gone') return { kind: 'gone' };
    if (back === 'taken') return { kind: 'details', notice: t('invite.error.taken') };
    if (back) return { kind: 'details', notice: t('invite.error.google') };
    return { kind: 'details' };
  });
  const invitation = useQuery({
    queryKey: ['invitation', token],
    queryFn: async () => {
      const { data, response } = await api.POST('/api/signup/check', { body: { token } });
      if (data) return data;
      if (response.status === 410) return null;
      throw new Error(response.status === 429 ? tooMany(response) : t('common.error'));
    },
    enabled: step.kind === 'details' && !!token,
    retry: false,
    staleTime: Infinity,
  });

  useEffect(() => {
    if (step.kind === 'done' || step.kind === 'gone') forgetInvitation();
  }, [step.kind]);

  const opened = (user: Me, codes: string[]) => {
    forgetInvitation();
    queryClient.setQueryData(queryKeys.me, user);
    setStep(codes.length ? { kind: 'recovery', codes } : { kind: 'done' });
  };
  const failed = (problem: 'gone' | 'expired' | 'taken') =>
    setStep(
      problem === 'gone' ? { kind: 'gone' } : { kind: 'details', notice: t(`invite.error.${problem}`) },
    );
  const restart = () => setStep({ kind: 'details' });

  let card: ReactNode;
  if (step.kind === 'recovery') {
    card = <Recovery codes={step.codes} onDone={() => setStep({ kind: 'done' })} />;
  } else if (step.kind === 'done') {
    card = (
      <>
        <h1>{t('setup.doneTitle')}</h1>
        <div className="sub">{t('setup.doneSub')}</div>
        <p>{t('invite.doneNext')}</p>
        <button
          type="button"
          className="primary block"
          onClick={() => void navigate('/settings/account', { replace: true })}
        >
          {t('invite.connect')}
        </button>
        <button type="button" className="block" onClick={() => void navigate('/', { replace: true })}>
          {t('setup.goToApp')}
        </button>
      </>
    );
  } else if (me.data) {
    card = (
      <>
        <h1>{t('invite.signedInTitle')}</h1>
        <div className="sub">{t('invite.signedInSub', { email: me.data.email })}</div>
        <Link to="/">{t('setup.goToApp')}</Link>
      </>
    );
  } else if (step.kind === 'gone' || !token || invitation.data === null) {
    card = (
      <>
        <h1>{t('invite.goneTitle')}</h1>
        <div className="sub">{t('invite.goneSub')}</div>
        <Link to="/sign-in">{t('setup.toSignIn')}</Link>
      </>
    );
  } else if (step.kind === 'totp') {
    card = <TotpStep token={token} step={step} onOpened={opened} onFailed={failed} onBack={restart} />;
  } else if (step.kind === 'passkey') {
    card = <PasskeyStep token={token} step={step} onOpened={opened} onFailed={failed} onBack={restart} />;
  } else if (invitation.isError) {
    card = (
      <>
        <ErrorBox message={invitation.error.message} />
        <button type="button" className="block" onClick={() => void invitation.refetch()}>
          {t('common.retry')}
        </button>
      </>
    );
  } else if (me.isPending || !invitation.data) {
    card = <p className="state">{t('common.loading')}</p>;
  } else {
    card = <Details token={token} google={invitation.data.google} notice={step.notice} onStep={setStep} />;
  }

  return (
    <SignUpFrame>
      {card}
      <Link className="policy" to="/privacy">
        {t('signIn.privacy')}
      </Link>
    </SignUpFrame>
  );
}

function Details({
  token,
  google,
  notice,
  onStep,
}: {
  token: string;
  google: boolean;
  notice?: string;
  onStep: (step: Step) => void;
}) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [passkey, setPasskey] = useState(false);
  const [accept, setAccept] = useState(false);
  const [error, setError] = useState(notice ?? '');
  const [busy, setBusy] = useState(false);
  const language = locale.startsWith('es') ? 'es' : 'en';

  const explain = (response: Response, problem: unknown) => {
    if (response.status === 410) return onStep({ kind: 'gone' });
    if (response.status === 409) return setError(t('invite.error.taken'));
    if (response.status === 429) return setError(tooMany(response));
    if (detailOf(problem).includes('breaches')) return setError(t('invite.error.pwned'));
    setError(t('common.error'));
  };

  const run = async (work: () => Promise<void>) => {
    setError('');
    setBusy(true);
    try {
      await work();
    } catch {
      setError(t('signIn.error.network'));
    } finally {
      setBusy(false);
    }
  };

  const withGoogle = () => {
    if (!accept) return setError(t('setup.error.accept'));
    void run(async () => {
      const { data, error, response } = await api.POST('/api/signup/google', {
        body: { token, accept, language },
      });
      if (data) location.assign(data.url);
      else explain(response, error);
    });
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!name.trim()) return setError(t('setup.error.name'));
    if (!/^\S+@\S+\.\S+$/.test(email)) return setError(t('signIn.error.invalidEmail'));
    if (!passkey && password.length < 12) return setError(t('setup.error.short'));
    if (!accept) return setError(t('setup.error.accept'));
    const person = { token, display_name: name.trim(), email, accept, language } as const;
    void run(async () => {
      if (passkey) {
        const { data, error, response } = await api.POST('/api/signup/passkey', { body: person });
        if (!data) return explain(response, error);
        const started = { email, emailCode: data.email_code };
        return onStep({ kind: 'passkey', started, options: data.options });
      }
      const { data, error, response } = await api.POST('/api/signup/password', {
        body: { ...person, password },
      });
      if (!data) return explain(response, error);
      const started = { email, emailCode: data.email_code };
      onStep({ kind: 'totp', started, secret: data.secret, qrSvg: data.qr_svg });
    });
  };

  return (
    <>
      <h1>{t('invite.title')}</h1>
      <div className="sub">{t('invite.sub')}</div>
      <ErrorBox message={error} />
      <div className="lrow">
        <label>
          <input type="checkbox" checked={accept} onChange={(e) => setAccept(e.target.checked)} />
          {t('invite.accept')}
        </label>
      </div>
      <div className="quick">
        {google && (
          <button type="button" className="block" onClick={withGoogle} disabled={busy}>
            <svg viewBox={`0 0 ${GOOGLE_G.size} ${GOOGLE_G.size}`} width="18" height="18" aria-hidden="true">
              <path d={GOOGLE_G.d} fill="currentColor" stroke="none" />
            </svg>
            {t('signIn.google')}
          </button>
        )}
      </div>
      <div className="or">{t('signIn.or')}</div>
      <form onSubmit={submit} noValidate>
        <label className="fld">
          {t('setup.name')}
          <input value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" maxLength={120} />
        </label>
        <label className="fld">
          {t('signIn.email')}
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value.trim())}
            autoComplete="username"
          />
        </label>
        {passkey ? (
          <p className="note">{t('invite.passkeyHelp')}</p>
        ) : (
          <NewPassword value={password} onChange={setPassword} />
        )}
        <button className="primary block" type="submit" disabled={busy}>
          {busy ? <span className="spin" aria-label={t('common.loading')} /> : t('setup.continue')}
        </button>
      </form>
      {passkeysSupported() && (
        <div className="lrow">
          <button type="button" className="link" onClick={() => setPasskey((v) => !v)}>
            {passkey ? t('invite.usePassword') : t('invite.usePasskey')}
          </button>
        </div>
      )}
    </>
  );
}

interface LastStep<K extends Step['kind']> {
  token: string;
  step: Extract<Step, { kind: K }>;
  onOpened: (me: Me, codes: string[]) => void;
  onFailed: (problem: 'gone' | 'expired' | 'taken') => void;
  onBack: () => void;
}

/** Opens the account. Returns what to show when a code was wrong, or null when there is nothing to. */
async function confirm(
  { token, onOpened, onFailed }: Pick<LastStep<'totp'>, 'token' | 'onOpened' | 'onFailed'>,
  proof: { email_code: string; totp_code?: string; credential?: Record<string, unknown> },
): Promise<string | null> {
  try {
    const { data, error, response } = await api.POST('/api/signup/confirm', {
      body: { token, totp_code: '', ...proof, device_name: deviceName() },
    });
    if (data) {
      onOpened(data.me, data.recovery_codes);
      return null;
    }
    const detail = detailOf(error);
    if (response.status === 410) onFailed('gone');
    else if (response.status === 409 && detail.includes('e-mail')) onFailed('taken');
    else if (response.status === 409) onFailed('expired');
    else if (response.status === 429) return tooMany(response);
    else if (response.status === 401)
      return t(detail.includes('e-mail') ? 'invite.error.emailCode' : 'invite.error.totp');
    else return t(proof.credential ? 'invite.error.passkey' : 'common.error');
    return null;
  } catch {
    return t('signIn.error.network');
  }
}

function EmailCode({
  email,
  value,
  onChange,
}: {
  email: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <label className="fld">
      {t('invite.emailCode')}
      <input
        value={value}
        onChange={(e) => onChange(e.target.value.replace(/\D/g, '').slice(0, 6))}
        inputMode="numeric"
        autoComplete="off"
      />
      <small className="help">{t('invite.emailCodeHelp', { email })}</small>
    </label>
  );
}

function Back({ onBack }: { onBack: () => void }) {
  return (
    <div className="lrow">
      <button type="button" className="link" onClick={onBack}>
        {t('invite.changeDetails')}
      </button>
    </div>
  );
}

function TotpStep({ step, onBack, ...rest }: LastStep<'totp'>) {
  const [emailCode, setEmailCode] = useState('');
  const verify = async (code: string) => {
    if (step.started.emailCode && emailCode.length < 6) return t('invite.error.emailCode');
    return confirm(rest, { email_code: emailCode, totp_code: code });
  };
  return (
    <>
      <h1>{t('setup.totpTitle')}</h1>
      {step.started.emailCode && (
        <EmailCode email={step.started.email} value={emailCode} onChange={setEmailCode} />
      )}
      <div className="sub">{t('setup.totpSub')}</div>
      <TotpKey secret={step.secret} qrSvg={step.qrSvg} />
      <CodeForm submitLabel={t('setup.totpVerify')} onCode={verify} />
      <Back onBack={onBack} />
    </>
  );
}

function PasskeyStep({ step, onBack, ...rest }: LastStep<'passkey'>) {
  const [emailCode, setEmailCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  // Made once: a mistyped code must not leave a second passkey on the device.
  const [credential, setCredential] = useState<Record<string, unknown> | null>(null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (step.started.emailCode && emailCode.length < 6) return setError(t('invite.error.emailCode'));
    setError('');
    setBusy(true);
    try {
      let made = credential;
      if (!made) {
        const created = (await navigator.credentials.create({
          publicKey: creationOptions(step.options),
        })) as PublicKeyCredential | null;
        if (!created) return setError(t('invite.error.passkey'));
        made = attestationJson(created);
        setCredential(made);
      }
      setError((await confirm(rest, { email_code: emailCode, credential: made })) ?? '');
    } catch {
      setError(t('invite.error.passkey'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <h1>{t('invite.passkeyTitle')}</h1>
      <div className="sub">{t('invite.passkeyHelp')}</div>
      <ErrorBox message={error} />
      <form onSubmit={(e) => void submit(e)} noValidate>
        {step.started.emailCode && (
          <EmailCode email={step.started.email} value={emailCode} onChange={setEmailCode} />
        )}
        <button className="primary block" type="submit" disabled={busy}>
          {busy ? <span className="spin" aria-label={t('common.loading')} /> : t('invite.passkeyCreate')}
        </button>
      </form>
      <Back onBack={onBack} />
    </>
  );
}
