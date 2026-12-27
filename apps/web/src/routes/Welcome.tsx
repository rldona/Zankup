import {
  activitiesReady,
  estimatedMaxHr,
  healthSettingsQuery,
  isoDay,
  keysQuery,
  meQuery,
  queryKeys,
  settingsQuery,
  welcomeQuery,
  welcomeStep,
  type Me,
  type MessageKey,
  type Preferences,
  type Sport,
  type WelcomeStep,
} from '@zankup/core';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Link, Navigate, useSearchParams } from 'react-router';

import { api } from '../api';
import { t } from '../i18n';
import { useSaveSettings } from '../settings';
import { GOOGLE_RESULTS } from '../health/google';
import { SportPicker } from '../SportPicker';
import { ServiceKeyForm } from '../settings/ServiceKey';
import { PageSkeleton } from '../Skeleton';
import { useSync } from '../sync';
import { SyncProgress } from '../SyncProgress';
import { Wordmark } from '../Wordmark';
import { ImportFiles, ImportList } from './Library';

const GARMIN_KEYS = 'https://connect.garmin.com/app/settings/personalApiToken';
const GARMIN_EXPORT = 'https://www.garmin.com/account/datamanagement/exportdata/';
const STRAVA_ACCOUNT = 'https://www.strava.com/settings/profile';
const ANTHROPIC_KEYS = 'https://console.anthropic.com/settings/keys';
const RESEND_KEYS = 'https://resend.com/api-keys';

const STEPS: Record<WelcomeStep, MessageKey> = {
  1: 'welcome.step.you',
  2: 'welcome.step.activities',
  3: 'welcome.step.optional',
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
      <main className="welcome">
        <header>
          <Wordmark height="1.4rem" />
          <Link to="/">{t('first.home')}</Link>
        </header>
        <h1>{t('welcome.step.activities')}</h1>
        <Ways garmin={state.data.garmin} admin={me.data.is_admin} />
        {activitiesReady(state.data) && (
          <p className="ok" role="status">
            {t('welcome.activities.ready')}
          </p>
        )}
      </main>
    );

  // Back from Google Health, which is in the last step.
  const start = params.has('health') && !state.data.missing.length ? 3 : welcomeStep(state.data);
  const step = picked ?? start;
  return (
    <main className="welcome">
      <header>
        <Wordmark height="1.4rem" />
        <Link to="/settings/account">{t('welcome.account')}</Link>
      </header>
      <h1>{t('welcome.title')}</h1>
      <ol className="welcomesteps" aria-label={t('welcome.steps')}>
        {([1, 2, 3] as const).map((n) => (
          <li
            key={n}
            className={n < step ? 'done' : n === step ? 'on' : undefined}
            aria-current={n === step ? 'step' : undefined}
          >
            {t(STEPS[n])}
          </li>
        ))}
      </ol>
      <h2 ref={heading} tabIndex={-1}>
        {t(STEPS[step])}
      </h2>
      {step === 1 && <You me={me.data} settings={settings.data} onNext={() => setPicked(2)} />}
      {step === 2 && (
        <Activities
          ready={activitiesReady(state.data)}
          garmin={state.data.garmin}
          admin={me.data.is_admin}
          onBack={() => setPicked(1)}
          onNext={() => setPicked(3)}
        />
      )}
      {step === 3 && <Optional result={params.get('health')} onBack={() => setPicked(2)} />}
    </main>
  );
}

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
  const [incomplete, setIncomplete] = useState(false);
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
    const ok = event.currentTarget.checkValidity() && !!name.trim() && sports.length > 0;
    setIncomplete(!ok);
    if (ok) save.mutate();
  };
  return (
    <form className="panel" onSubmit={submit} noValidate>
      <p className="note">{t('welcome.you.help')}</p>
      {me.avatar_url && (
        <div className="welcomephoto">
          <img className="avatar" src={me.avatar_url} alt="" referrerPolicy="no-referrer" />
          <span className="note">{t('welcome.you.photo')}</span>
        </div>
      )}
      <div className="fields">
        <label className="field">
          <b>{t('profile.name')}</b>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            autoComplete="name"
            maxLength={120}
            required
          />
        </label>
        <label className="field">
          <b>{t('profile.birth')}</b>
          <input
            type="date"
            value={birth}
            onChange={(e) => setBirth(e.target.value)}
            min="1900-01-01"
            max={isoDay(today)}
            autoComplete="bday"
            required
          />
        </label>
        <label className="field">
          <b>{t('profile.weight')}</b>
          <input
            type="number"
            inputMode="decimal"
            min={20}
            max={300}
            step="any"
            value={weight}
            onChange={(e) => setWeight(e.target.value)}
            required
          />
        </label>
        <label className="field">
          <b>{t('settings.hrMax')}</b>
          <input
            type="number"
            inputMode="numeric"
            min={100}
            max={240}
            value={hrMax}
            onChange={(e) => setHrMax(e.target.value)}
            aria-describedby="welcome-hr"
            required
          />
          <small className="note" id="welcome-hr">
            {t('welcome.you.hrHelp')}
          </small>
        </label>
      </div>
      {estimate && hrMax !== String(estimate) && (
        <button type="button" className="link" onClick={() => setHrMax(String(estimate))}>
          {t('welcome.you.hrEstimate', { value: estimate })}
        </button>
      )}
      <h3 id="welcome-sports">{t('welcome.you.sports')}</h3>
      <SportPicker labelledBy="welcome-sports" value={sports} onChange={setSports} />
      {(incomplete || save.isError) && (
        <p className="warn" role="alert">
          {incomplete ? t('welcome.you.error') : save.error?.message}
        </p>
      )}
      <div className="actions end">
        <button type="submit" className="primary" disabled={save.isPending}>
          {t('welcome.next')}
        </button>
      </div>
    </form>
  );
}

const Out = ({ href, children }: { href: string; children: ReactNode }) => (
  <a href={href} target="_blank" rel="noreferrer">
    {children}
  </a>
);

/** One of the choices of a step, closed until chosen. */
function Choice({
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
    <details className="panel choice" open={open}>
      <summary>
        <span>
          <b>{title}</b>
          <small className="note">{note}</small>
        </span>
        {on && <span className="badge success">{t('welcome.optional.on')}</span>}
      </summary>
      <div className="choicebody">{children}</div>
    </details>
  );
}

/** The ways for activities to arrive, each with its instructions and links. */
function Ways({ garmin, admin }: { garmin: boolean; admin: boolean }) {
  return (
    <>
      <p className="note">{t('welcome.activities.help')}</p>
      <Choice title={t('welcome.garmin.title')} note={t('welcome.garmin.note')} on={garmin}>
        <ol>
          <li>{t('welcome.garmin.step1')}</li>
          <li>{t('welcome.garmin.step2')}</li>
          <li>{t('welcome.garmin.step3')}</li>
          <li>{t('welcome.garmin.step4')}</li>
        </ol>
        <p>
          <Out href={GARMIN_KEYS}>{t('welcome.garmin.open')}</Out>
        </p>
        {!admin && <p className="note">{t('keys.garminTerms')}</p>}
        <ServiceKeyForm name="garmin" />
        {garmin && <BringGarmin />}
      </Choice>
      <Choice title={t('welcome.files.title')} note={t('welcome.files.note')}>
        <ul>
          <li>
            {t('welcome.files.garmin')} <Out href={GARMIN_EXPORT}>{t('welcome.files.garminAll')}</Out>
          </li>
          <li>{t('welcome.files.strava')}</li>
          <li>{t('welcome.files.other')}</li>
        </ul>
        <ImportFiles />
      </Choice>
      <Choice title={t('welcome.strava.title')} note={t('welcome.strava.note')}>
        <ol>
          <li>{t('welcome.strava.step1')}</li>
          <li>{t('welcome.strava.step2')}</li>
          <li>{t('welcome.strava.step3')}</li>
        </ol>
        <p>
          <Out href={STRAVA_ACCOUNT}>{t('welcome.strava.open')}</Out>
        </p>
        <ImportFiles />
      </Choice>
      <ImportList quiet />
    </>
  );
}

/** Step 2: at least one way in. Whoever waits for Strava's e-mail can go on without one. */
function Activities({
  ready,
  garmin,
  admin,
  onBack,
  onNext,
}: {
  ready: boolean;
  garmin: boolean;
  admin: boolean;
  onBack: () => void;
  onNext: () => void;
}) {
  return (
    <>
      <Ways garmin={garmin} admin={admin} />
      <p className={ready ? 'ok' : 'note'} role="status">
        {t(ready ? 'welcome.activities.ready' : 'welcome.activities.laterHelp')}
      </p>
      <div className="actions end">
        <button type="button" onClick={onBack}>
          {t('welcome.back')}
        </button>
        <button type="button" className={ready ? 'primary' : undefined} onClick={onNext}>
          {t(ready ? 'welcome.next' : 'welcome.activities.later')}
        </button>
      </div>
    </>
  );
}

/** With the key saved: the whole history or just the latest, both in the background. */
function BringGarmin() {
  const { latest, running, start } = useSync();
  const busy = running || start.isPending;
  return (
    <div className="bring">
      {latest ? (
        <SyncProgress run={latest} />
      ) : (
        <p>
          <b>{t('welcome.garmin.bring')}</b>
        </p>
      )}
      {running && <p className="note">{t('welcome.garmin.keepGoing')}</p>}
      {start.isError && (
        <p className="warn" role="alert">
          {start.error.message}
        </p>
      )}
      {!running && (
        <div className="actions">
          <button type="button" className="primary" disabled={busy} onClick={() => start.mutate(true)}>
            {t('welcome.garmin.all')}
          </button>
          <button type="button" disabled={busy} onClick={() => start.mutate(false)}>
            {t('welcome.garmin.recent')}
          </button>
        </div>
      )}
    </div>
  );
}

/** Step 3: everything here can wait, and lives in Settings afterwards. */
function Optional({ result, onBack }: { result: string | null; onBack: () => void }) {
  const queryClient = useQueryClient();
  const keys = useQuery(keysQuery(api));
  const health = useQuery(healthSettingsQuery(api));
  const has = (name: string) => keys.data?.some((k) => k.name === name && k.configured);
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
      <p className="note">{t('welcome.optional.help')}</p>
      <Choice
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
          <p>
            <a className="button" href="/api/wellness/google/start">
              {t('health.google.connect')}
            </a>
          </p>
        )}
      </Choice>
      <Choice title={t('coach.title')} note={t('welcome.coach.note')} on={has('anthropic')}>
        <p className="note">{t('keys.anthropicHelp')}</p>
        <p>
          <Out href={ANTHROPIC_KEYS}>{t('welcome.coach.open')}</Out>
        </p>
        <ServiceKeyForm name="anthropic" />
      </Choice>
      <Choice title={t('welcome.alerts.title')} note={t('welcome.alerts.note')} on={has('resend')}>
        <p className="note">{t('instance.alertsOwnHelp')}</p>
        <p>
          <Out href={RESEND_KEYS}>{t('welcome.alerts.open')}</Out>
        </p>
        <ServiceKeyForm name="resend" />
      </Choice>
      {finish.isError && (
        <p className="warn" role="alert">
          {finish.error.message}
        </p>
      )}
      <div className="actions end">
        <button type="button" onClick={onBack}>
          {t('welcome.back')}
        </button>
        <button type="button" className="primary" disabled={finish.isPending} onClick={() => finish.mutate()}>
          {t('welcome.finish')}
        </button>
      </div>
    </>
  );
}
