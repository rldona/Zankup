import {
  activitiesReady,
  estimatedMaxHr,
  healthSettingsQuery,
  isoDay,
  meQuery,
  queryKeys,
  settingsQuery,
  welcomeQuery,
  welcomeStep,
  type Me,
  type MessageKey,
  type Preferences,
  type ServiceKey,
  type Sport,
  type Welcome as WelcomeState,
  type WelcomeStep,
} from '@zankup/core';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState, type FormEvent, type ReactNode, type Ref } from 'react';
import { Link, Navigate, useSearchParams } from 'react-router';

import { api } from '../api';
import { GOOGLE_RESULTS } from '../health/google';
import '../home/home.css';
import { locale, t } from '../i18n';
import { useImports } from '../import/data';
import { GARMIN_EXPORT, STRAVA_ACCOUNT } from '../import/links';
import { MaterialIcon } from '../MaterialIcon';
import { useSaveSettings } from '../settings';
import { useServiceKey } from '../settings/useServiceKey';
import '../signin/access.css';
import { ErrorBox } from '../signin/CodeForm';
import { Stride } from '../signin/Stride';
import { PageSkeleton } from '../Skeleton';
import { SportPicker } from '../SportPicker';
import { useSync } from '../sync';
import { SyncProgress } from '../SyncProgress';
import '../welcome/welcome.css';
import { Wordmark } from '../Wordmark';
import { ImportFiles, ImportList } from './Library';

const GARMIN_KEYS = 'https://connect.garmin.com/app/settings/personalApiToken';
const ANTHROPIC_KEYS = 'https://console.anthropic.com/settings/keys';
const RESEND_KEYS = 'https://resend.com/api-keys';

const STEPS: Record<WelcomeStep, { title: MessageKey; sub: MessageKey }> = {
  1: { title: 'welcome.you.title', sub: 'welcome.you.sub' },
  2: { title: 'welcome.activities.title', sub: 'welcome.activities.sub' },
  3: { title: 'welcome.optional.title', sub: 'welcome.optional.sub' },
};

/**
 * The first run of a new account (OS-808): who you are, where your activities come from and what is
 * optional. Each step saves to its usual place, so leaving halfway loses nothing: it opens again at the
 * first step with something left.
 */
export function Welcome() {
  const [params] = useSearchParams();
  const me = useQuery(meQuery(api));
  const settings = useQuery(settingsQuery(api));
  const state = useQuery({
    ...welcomeQuery(api),
    refetchInterval: (q) => (q.state.data?.importing ? 5000 : false),
  });
  const [picked, setPicked] = useState<WelcomeStep | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    // A new step starts at its top, and a screen reader hears its title.
    if (!picked) return;
    window.scrollTo(0, 0);
    heading.current?.focus();
  }, [picked]);

  // Home's first steps (OS-810) come back for the second one, on its own.
  const later = !!me.data?.welcomed && params.get('step') === 'activities';
  if (me.data?.welcomed && !later) return <Navigate to="/" replace />;
  const failed = [me, settings, state].find((q) => q.isError && !q.data);
  if (failed)
    return (
      <p className="state" role="alert">
        {t('common.error')}{' '}
        <button type="button" onClick={() => void failed.refetch()}>
          {t('common.retry')}
        </button>
      </p>
    );
  if (!me.data || !settings.data || !state.data) return <PageSkeleton />;

  if (later)
    return (
      <Frame title={t(STEPS[2].title)} sub={t(STEPS[2].sub)} link={<Link to="/">{t('first.home')}</Link>}>
        <Ways state={state.data} admin={me.data.is_admin} />
      </Frame>
    );

  // Back from Google Health, which is in the last step.
  const start = params.has('health') && !state.data.missing.length ? 3 : welcomeStep(state.data);
  const step = picked ?? start;
  return (
    <Frame
      step={step}
      title={t(STEPS[step].title)}
      sub={t(STEPS[step].sub)}
      link={<Link to="/settings/account">{t('welcome.account')}</Link>}
      heading={heading}
    >
      {step === 1 && <You me={me.data} settings={settings.data} onNext={() => setPicked(2)} />}
      {step === 2 && (
        <Activities
          state={state.data}
          admin={me.data.is_admin}
          onBack={() => setPicked(1)}
          onNext={() => setPicked(3)}
        />
      )}
      {step === 3 && <Optional result={params.get('health')} onBack={() => setPicked(2)} />}
    </Frame>
  );
}

/** The band with the step, drawn as far along the brand's stride, and the step under it. */
function Frame({
  step,
  title,
  sub,
  link,
  heading,
  children,
}: {
  step?: WelcomeStep;
  title: string;
  sub: string;
  link: ReactNode;
  heading?: Ref<HTMLHeadingElement>;
  children: ReactNode;
}) {
  return (
    <div className="todaypage welcomepage">
      <header className="hero">
        <div className="wrap">
          <div className="welcometop">
            <Wordmark height="1.3rem" />
            {link}
          </div>
          <div className="welcomeband">
            <div className="herotext">
              {step && <p className="herodate">{t('welcome.stepOf', { step })}</p>}
              <h1 ref={heading} tabIndex={-1}>
                {title}
              </h1>
              <p className="lead">{sub}</p>
            </div>
            <Stride arches={3} done={step ? step / 3 : 1} />
          </div>
        </div>
      </header>
      <main className="wrap welcomebody">
        <div>{children}</div>
      </main>
    </div>
  );
}

/** The buttons at the foot of a step. */
const Foot = ({ onBack, children }: { onBack?: () => void; children: ReactNode }) => (
  <div className="welcomefoot">
    {onBack && (
      <button type="button" onClick={onBack}>
        {t('welcome.back')}
      </button>
    )}
    {children}
  </div>
);

const FIELDS = ['name', 'birth', 'weight', 'hr'] as const;

/** Step 1: what the zones, the load and the estimates are worked out from. All of it is required. */
function You({ me, settings, onNext }: { me: Me; settings: Preferences; onNext: () => void }) {
  const queryClient = useQueryClient();
  const saveSettings = useSaveSettings();
  const [today] = useState(() => new Date());
  const [name, setName] = useState(me.display_name ?? '');
  const [birth, setBirth] = useState(me.birth_date ?? '');
  const [weight, setWeight] = useState(me.weight_kg?.toString() ?? '');
  const [hrMax, setHrMax] = useState(settings.hr_max?.toString() ?? '');
  const [sports, setSports] = useState<Sport[]>(me.sports ?? []);
  const [problem, setProblem] = useState('');
  const [wrong, setWrong] = useState<string[]>([]);
  const estimate = estimatedMaxHr(birth, today);
  const save = useMutation({
    mutationFn: async () => {
      const { data, error } = await api.PATCH('/api/auth/me', {
        body: { display_name: name.trim(), birth_date: birth, weight_kg: Number(weight), sports },
      });
      if (!data) {
        const detail = (error as { detail?: unknown } | undefined)?.detail;
        throw new Error(typeof detail === 'string' ? detail : t('common.error'));
      }
      await saveSettings.mutateAsync({ hr_max: Number(hrMax) });
      return data;
    },
    onSuccess: async (data) => {
      queryClient.setQueryData(queryKeys.me, data);
      await queryClient.invalidateQueries({ queryKey: queryKeys.welcome });
      onNext();
    },
  });
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const values = { name, birth, weight, hr: hrMax };
    const form = event.currentTarget.elements;
    const input = (field: string) => form.namedItem(field) as HTMLInputElement;
    const bad: string[] = FIELDS.filter((f) => !values[f].trim() || !input(f).checkValidity());
    const first = bad[0];
    // Something written that does not do is to be checked, not missing.
    const empty = bad.every((f) => !values[f as keyof typeof values].trim() && !input(f).validity.badInput);
    if (!sports.length) bad.push('sports');
    setWrong(bad);
    if (bad.length) {
      const fields = new Intl.ListFormat(locale, { type: 'conjunction' }).format(
        bad.map((f) => t(`welcome.missing.${f as (typeof FIELDS)[number] | 'sports'}`)),
      );
      setProblem(t(empty ? 'welcome.missing' : 'welcome.check', { fields }));
      if (first) input(first).focus();
      return;
    }
    setProblem('');
    save.mutate();
  };
  return (
    <form onSubmit={submit} noValidate>
      <ErrorBox message={problem || save.error?.message || ''} />
      {me.avatar_url && (
        <div className="welcomephoto">
          <img className="avatar" src={me.avatar_url} alt="" referrerPolicy="no-referrer" />
          <span>{t('welcome.you.photo')}</span>
        </div>
      )}
      <div className="welcomefields">
        <label className="fld">
          {t('profile.name')}
          <input
            name="name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            autoComplete="name"
            maxLength={120}
            aria-invalid={wrong.includes('name') || undefined}
            required
          />
        </label>
        <label className="fld">
          {t('profile.birth')}
          <input
            name="birth"
            type="date"
            value={birth}
            onChange={(e) => setBirth(e.target.value)}
            min="1900-01-01"
            max={isoDay(today)}
            autoComplete="bday"
            aria-invalid={wrong.includes('birth') || undefined}
            required
          />
        </label>
        <label className="fld">
          {t('profile.weight')}
          <input
            name="weight"
            type="number"
            inputMode="decimal"
            min={20}
            max={300}
            step="any"
            value={weight}
            onChange={(e) => setWeight(e.target.value)}
            aria-invalid={wrong.includes('weight') || undefined}
            required
          />
        </label>
        <div>
          <label className="fld">
            {t('welcome.you.hr')}
            <input
              name="hr"
              type="number"
              inputMode="numeric"
              min={100}
              max={240}
              value={hrMax}
              onChange={(e) => setHrMax(e.target.value)}
              aria-invalid={wrong.includes('hr') || undefined}
              required
            />
          </label>
          {estimate && hrMax !== String(estimate) && (
            <button type="button" className="link" onClick={() => setHrMax(String(estimate))}>
              {t('welcome.you.hrEstimate', { value: estimate })}
            </button>
          )}
        </div>
      </div>
      <h2 id="welcome-sports">{t('welcome.you.sports')}</h2>
      <SportPicker labelledBy="welcome-sports" value={sports} onChange={setSports} />
      <Foot>
        <button type="submit" className="primary" disabled={save.isPending}>
          {t('welcome.next')}
        </button>
      </Foot>
    </form>
  );
}

const Out = ({ href, children }: { href: string; children: ReactNode }) => (
  <a className="golink" href={href} target="_blank" rel="noreferrer">
    {children}
    <MaterialIcon name="chevron_right" />
  </a>
);

/** A service's key: written once, tried by the server and never shown again. */
function KeyForm({ name, label, submit }: { name: ServiceKey['name']; label: string; submit: string }) {
  const { save } = useServiceKey(name);
  const [value, setValue] = useState('');
  const [expires, setExpires] = useState('');
  const [short, setShort] = useState(false);
  const send = (event: FormEvent) => {
    event.preventDefault();
    setShort(value.trim().length < 8);
    if (value.trim().length >= 8) save.mutate({ value, expires });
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

const WAYS = ['garmin', 'files', 'strava'] as const;
type Way = (typeof WAYS)[number];

/** Step 2's choice: one way for the activities to arrive at a time, and how it is going. */
function Ways({ state, admin }: { state: WelcomeState; admin: boolean }) {
  const [way, setWay] = useState<Way>('garmin');
  return (
    <>
      <fieldset className="ways">
        <legend className="vh">{t('welcome.activities.title')}</legend>
        {WAYS.map((w) => (
          <label key={w}>
            <input type="radio" name="way" checked={way === w} onChange={() => setWay(w)} />
            <span>
              <b>{t(`welcome.${w}.title`)}</b>
              <small>{t(`welcome.${w}.note`)}</small>
            </span>
          </label>
        ))}
      </fieldset>
      {way === 'garmin' &&
        (state.garmin ? (
          <BringGarmin />
        ) : (
          <div className="way">
            <ol>
              <li>{t('welcome.garmin.step1')}</li>
              <li>{t('welcome.garmin.step2')}</li>
              <li>{t('welcome.garmin.step3')}</li>
            </ol>
            <Out href={GARMIN_KEYS}>{t('welcome.garmin.open')}</Out>
            {!admin && <p className="soft">{t('keys.garminTerms')}</p>}
            <KeyForm name="garmin" label={t('welcome.garmin.key')} submit={t('welcome.garmin.connect')} />
          </div>
        ))}
      {way === 'files' && (
        <div className="way">
          <p>{t('welcome.files.how')}</p>
          <Out href={GARMIN_EXPORT}>{t('welcome.files.garminAll')}</Out>
          <ImportFiles />
        </div>
      )}
      {way === 'strava' && (
        <div className="way">
          <ol>
            <li>{t('welcome.strava.step1')}</li>
            <li>{t('welcome.strava.step2')}</li>
            <li>{t('welcome.strava.step3')}</li>
          </ol>
          <Out href={STRAVA_ACCOUNT}>{t('welcome.strava.open')}</Out>
          <ImportFiles />
        </div>
      )}
      <Coming state={state} />
    </>
  );
}

/** What is already on its way, or here: Garmin's sync and the files being read. */
function Coming({ state }: { state: WelcomeState }) {
  const { latest, running } = useSync();
  const imports = useImports();
  const busy = running || state.importing;
  if (!latest && !imports.data?.length && !state.activities) return null;
  return (
    <section className="coming" aria-live="polite">
      {(busy || state.activities) && (
        <h2>{t(busy ? 'welcome.activities.coming' : 'welcome.activities.here')}</h2>
      )}
      {latest && <SyncProgress run={latest} />}
      <ImportList quiet />
      {busy && <p>{t('welcome.garmin.keepGoing')}</p>}
    </section>
  );
}

/** Step 2: at least one way in. Whoever waits for Strava's e-mail can go on without one. */
function Activities({
  state,
  admin,
  onBack,
  onNext,
}: {
  state: WelcomeState;
  admin: boolean;
  onBack: () => void;
  onNext: () => void;
}) {
  const ready = activitiesReady(state);
  return (
    <>
      <Ways state={state} admin={admin} />
      {!ready && <p className="soft">{t('welcome.activities.laterHelp')}</p>}
      <Foot onBack={onBack}>
        <button type="button" className={ready ? 'primary' : undefined} onClick={onNext}>
          {t(ready ? 'welcome.next' : 'welcome.activities.later')}
        </button>
      </Foot>
    </>
  );
}

/** With the key saved: the whole history or just the latest, both in the background. */
function BringGarmin() {
  const { running, start } = useSync();
  if (running) return null;
  return (
    <div className="way">
      <h2>{t('welcome.garmin.bring')}</h2>
      <ErrorBox message={start.error?.message ?? ''} />
      <div className="bring">
        <button
          type="button"
          className="primary"
          disabled={start.isPending}
          onClick={() => start.mutate(true)}
        >
          {t('welcome.garmin.all')}
        </button>
        <button type="button" disabled={start.isPending} onClick={() => start.mutate(false)}>
          {t('welcome.garmin.recent')}
        </button>
      </div>
    </div>
  );
}

/** One of the optional things: what it is for, and how to turn it on, closed until asked. */
function Extra({
  title,
  note,
  on,
  open,
  children,
}: {
  title: string;
  note: string;
  on?: boolean;
  open?: boolean;
  children: ReactNode;
}) {
  return (
    <details className="extra" open={open}>
      <summary>
        <span>
          <b>{title}</b>
          <small>{note}</small>
        </span>
        {on && <span className="badge success">{t('welcome.optional.on')}</span>}
        <MaterialIcon name="keyboard_arrow_down" />
      </summary>
      <div className="way">{children}</div>
    </details>
  );
}

/** Step 3: everything here can wait, and lives in Settings afterwards. */
function Optional({ result, onBack }: { result: string | null; onBack: () => void }) {
  const queryClient = useQueryClient();
  const coach = useServiceKey('anthropic').key?.configured;
  const alerts = useServiceKey('resend').key?.configured;
  const health = useQuery(healthSettingsQuery(api));
  const google = health.data?.sources.find((s) => s.source === 'google_health');
  const outcome = GOOGLE_RESULTS[result ?? ''];
  const finish = useMutation({
    mutationFn: async () => {
      const { data } = await api.POST('/api/welcome/finish');
      if (!data) throw new Error(t('common.error'));
      return data;
    },
    // Once `welcomed` is here, the Welcome itself goes to Home.
    onSuccess: (data) => queryClient.setQueryData(queryKeys.me, data),
  });
  return (
    <>
      <Extra
        title={t('welcome.health.title')}
        note={t('welcome.health.note')}
        on={health.data?.sources.some((s) => s.connected)}
        open={!!outcome}
      >
        {outcome && (
          <p className={outcome.ok ? 'ok' : 'warn'} role="status">
            {t(outcome.text)}
          </p>
        )}
        <ul>
          <li>{t('welcome.health.garmin')}</li>
          <li>{t('welcome.health.connect')}</li>
          {google?.available && <li>Google Health: {t('health.google.note')}</li>}
        </ul>
        {google?.available && !google.connected && (
          <a className="button" href="/api/wellness/google/start">
            {t('health.google.connect')}
          </a>
        )}
      </Extra>
      <Extra title={t('coach.title')} note={t('welcome.coach.note')} on={coach}>
        <Out href={ANTHROPIC_KEYS}>{t('welcome.coach.open')}</Out>
        {!coach && <KeyForm name="anthropic" label={t('keys.anthropic')} submit={t('settings.save')} />}
      </Extra>
      <Extra title={t('welcome.alerts.title')} note={t('welcome.alerts.note')} on={alerts}>
        <p className="soft">{t('instance.alertsOwnHelp')}</p>
        <Out href={RESEND_KEYS}>{t('welcome.alerts.open')}</Out>
        {!alerts && <KeyForm name="resend" label={t('welcome.alerts.key')} submit={t('settings.save')} />}
      </Extra>
      <ErrorBox message={finish.error?.message ?? ''} />
      <Foot onBack={onBack}>
        <button type="button" className="primary" disabled={finish.isPending} onClick={() => finish.mutate()}>
          {t('welcome.finish')}
        </button>
      </Foot>
    </>
  );
}
