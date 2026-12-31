import { queryKeys, setupStatusQuery, type Me } from '@zankup/core';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router';

import { api } from '../api';
import { t } from '../i18n';
import { MaterialIcon } from '../MaterialIcon';
import { CodeForm, ErrorBox } from '../signin/CodeForm';
import { deviceName } from '../signin/device';
import { Frame } from '../signin/Frame';
import { NewPassword } from '../signin/Password';

type Totp = { setup_token: string; secret: string; uri: string; qr_svg: string };
type Step =
  | { kind: 'account'; notice?: string }
  | { kind: 'totp'; totp: Totp }
  | { kind: 'recovery'; me: Me; codes: string[] };

/** First-time sign-up (OS-221): account, two-step verification, recovery codes, and on to the Welcome. */
export function Setup() {
  const status = useQuery({ ...setupStatusQuery(api), retry: false });
  const [step, setStep] = useState<Step>({ kind: 'account' });
  const [draft, setDraft] = useState(EMPTY);
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  let card: ReactNode;
  if (step.kind === 'recovery') {
    const enter = () => {
      queryClient.setQueryData(queryKeys.me, step.me);
      queryClient.setQueryData(queryKeys.setup, { open: false });
      void navigate('/', { replace: true });
    };
    card = <Recovery codes={step.codes} onDone={enter} />;
  } else if (step.kind === 'totp') {
    card = (
      <TotpStep
        totp={step.totp}
        onExpired={() => setStep({ kind: 'account', notice: t('setup.error.expired') })}
        onBack={() => setStep({ kind: 'account' })}
        onDone={(me, codes) => setStep({ kind: 'recovery', me, codes })}
      />
    );
  } else if (status.isPending) {
    card = <p className="state">{t('common.loading')}</p>;
  } else if (status.data?.open === false) {
    card = (
      <>
        <h1>{t('setup.closedTitle')}</h1>
        <p className="sub">{t('setup.closedSub')}</p>
        <Link className="button primary block" to="/sign-in">
          {t('setup.toSignIn')}
        </Link>
      </>
    );
  } else {
    card = (
      <AccountStep
        draft={draft}
        onDraft={(change) => setDraft((d) => ({ ...d, ...change }))}
        notice={step.notice}
        onTotp={(totp) => setStep({ kind: 'totp', totp })}
      />
    );
  }

  if (status.data?.open === false && step.kind === 'account') return <Frame>{card}</Frame>;
  return (
    <Frame claim={t('access.firstClaim')} done={0.4}>
      {card}
    </Frame>
  );
}

/** What was written about the account, kept when coming back to it; the password is not. */
const EMPTY = { code: '', name: '', email: '', accept: false };
type Draft = typeof EMPTY;

function AccountStep({
  draft,
  onDraft,
  notice,
  onTotp,
}: {
  draft: Draft;
  onDraft: (change: Partial<Draft>) => void;
  notice?: string;
  onTotp: (totp: Totp) => void;
}) {
  const { code, name, email, accept } = draft;
  const [password, setPassword] = useState('');
  const [error, setError] = useState(notice ?? '');
  const [busy, setBusy] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (code.replace(/[^a-z0-9]/gi, '').length < 12) return setError(t('access.error.setupCode'));
    if (!name.trim()) return setError(t('setup.error.name'));
    if (!/^\S+@\S+\.\S+$/.test(email)) return setError(t('signIn.error.invalidEmail'));
    if (password.length < 12) return setError(t('setup.error.short'));
    if (!accept) return setError(t('access.error.accept'));
    setError('');
    setBusy(true);
    try {
      const {
        data,
        error: problem,
        response,
      } = await api.POST('/api/setup/account', {
        body: { code, display_name: name, email, password, accept },
      });
      if (data) return onTotp(data);
      if (response.status === 401) return setError(t('setup.error.code'));
      if (response.status === 429)
        return setError(t('signIn.error.tooMany', { seconds: response.headers.get('Retry-After') ?? '30' }));
      const detail = (problem as { detail?: unknown } | undefined)?.detail;
      if (typeof detail !== 'string') return setError(t('common.error'));
      setError(detail.includes('breaches') ? t('access.error.pwned') : detail);
    } catch {
      setError(t('signIn.error.network'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <h1>{t('access.firstTitle')}</h1>
      <p className="sub">{t('access.firstSub')}</p>
      <ErrorBox message={error} />
      <form onSubmit={(e) => void submit(e)} noValidate>
        <label className="fld">
          {t('setup.code')}
          <input
            value={code}
            onChange={(e) => onDraft({ code: e.target.value })}
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            placeholder="XXXX-XXXX-XXXX"
            autoFocus
          />
          <small className="help">{t('access.setupCodeHelp')}</small>
        </label>
        <label className="fld">
          {t('setup.name')}
          <input value={name} onChange={(e) => onDraft({ name: e.target.value })} autoComplete="name" />
        </label>
        <label className="fld">
          {t('signIn.email')}
          <input
            type="email"
            value={email}
            onChange={(e) => onDraft({ email: e.target.value.trim() })}
            autoComplete="username"
          />
        </label>
        <NewPassword value={password} onChange={setPassword} />
        <div className="lrow">
          <label>
            <input type="checkbox" checked={accept} onChange={(e) => onDraft({ accept: e.target.checked })} />
            {t('access.firstAccept')}
          </label>
        </div>
        <button className="primary block" type="submit" disabled={busy}>
          {busy ? <span className="spin" aria-label={t('common.loading')} /> : t('setup.continue')}
        </button>
      </form>
    </>
  );
}

/** The authenticator app's key, as a QR code and as text. */
export function TotpKey({ secret, qrSvg }: { secret: string; qrSvg: string }) {
  return (
    <div className="totpkey">
      {/* The QR code is an SVG drawn by our own API from the otpauth:// link. */}
      <div
        className="qr"
        role="img"
        aria-label={t('access.qr')}
        dangerouslySetInnerHTML={{ __html: qrSvg }}
      />
      <p>
        <b>{t('access.cantScan')}</b>
        {t('access.typeKey')}
        <code>{secret.match(/.{1,4}/g)?.join(' ')}</code>
      </p>
    </div>
  );
}

function TotpStep({
  totp,
  onExpired,
  onBack,
  onDone,
}: {
  totp: Totp;
  onExpired: () => void;
  onBack: () => void;
  onDone: (me: Me, codes: string[]) => void;
}) {
  const verify = async (code: string): Promise<string | null> => {
    try {
      const { data, error, response } = await api.POST('/api/setup/totp', {
        body: { setup_token: totp.setup_token, code, client: 'web', device_name: deviceName() },
      });
      if (data) {
        onDone(data.me, data.recovery_codes);
        return null;
      }
      const detail = (error as { detail?: unknown } | undefined)?.detail;
      if (response.status === 401 && typeof detail === 'string' && detail.includes('too long')) {
        onExpired();
        return null;
      }
      if (response.status === 401) return t('invite.error.totp');
      return typeof detail === 'string' ? detail : t('common.error');
    } catch {
      return t('signIn.error.network');
    }
  };

  return (
    <>
      <h1>{t('access.protectTitle')}</h1>
      <p className="sub">{t('access.protectSub')}</p>
      <TotpKey secret={totp.secret} qrSvg={totp.qr_svg} />
      <CodeForm label={t('access.appCode')} submitLabel={t('setup.totpVerify')} onCode={verify} />
      <button type="button" className="link" onClick={onBack}>
        {t('invite.changeDetails')}
      </button>
    </>
  );
}

/** The codes for the day the phone is lost, shown only now: it goes on once they are kept. */
export function Recovery({ codes, onDone }: { codes: string[]; onDone: () => void }) {
  const [saved, setSaved] = useState(false);
  const [copied, setCopied] = useState(false);
  const [downloaded, setDownloaded] = useState(false);
  const [error, setError] = useState('');
  const text = `Zankup recovery codes\n${location.host}\n\n${codes.join('\n')}\n`;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setError('');
    } catch {
      setError(t('access.error.copy')); // no clipboard without HTTPS
    }
  };
  const download = () => {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
    link.download = 'zankup-recovery-codes.txt';
    link.click();
    URL.revokeObjectURL(link.href);
    setDownloaded(true);
  };

  return (
    <>
      <h1>{t('access.codesTitle', { count: codes.length })}</h1>
      <p className="sub">{t('access.codesSub')}</p>
      <ErrorBox message={error} />
      <ul className="codes">
        {codes.map((code) => (
          <li key={code}>
            <code>{code}</code>
          </li>
        ))}
      </ul>
      <div className="row2">
        <button type="button" className="block" onClick={() => void copy()}>
          <MaterialIcon name="content_copy" />
          {copied ? t('setup.copied') : t('setup.copy')}
        </button>
        <button type="button" className="block" onClick={download}>
          <MaterialIcon name="download" />
          {downloaded ? t('access.downloaded') : t('setup.download')}
        </button>
      </div>
      <div className="lrow">
        <label>
          <input type="checkbox" checked={saved} onChange={(e) => setSaved(e.target.checked)} />
          {t('access.saved')}
        </label>
      </div>
      <button
        type="button"
        className="primary block"
        onClick={() => (saved ? onDone() : setError(t('access.error.save')))}
      >
        {t('setup.continue')}
      </button>
    </>
  );
}
