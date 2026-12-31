import {
  aiStatusQuery,
  formatters,
  meQuery,
  passkeysQuery,
  profileSummaryQuery,
  providersQuery,
  queryKeys,
  weightQuery,
  type MaterialIcon as MaterialIconName,
  type Me,
  type ProfileSummary,
  type Sport,
} from '@zankup/core';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Link, Navigate, useSearchParams } from 'react-router';

import { api } from '../api';
import { Modal } from '../detail/Tools';
import '../form/form.css';
import '../home/home.css';
import { locale, t } from '../i18n';
import { MaterialIcon } from '../MaterialIcon';
import { usePrefs } from '../prefs';
import { ThemePicker } from '../settings/ThemePicker';
import { deviceName } from '../signin/device';
import { useSignOut } from '../signin/useSignOut';
import { attestationJson, creationOptions, passkeysSupported } from '../signin/webauthn';
import { CardSkeleton, PageSkeleton, Pulse } from '../Skeleton';
import { SportPicker } from '../SportPicker';
import { CardTitle } from '../ui';
import { Physical, Preferences } from '../you/Data';
import { GearInUse } from '../you/GearInUse';
import { BySport, Records } from '../you/Numbers';
import { useWhole } from '../you/whole';
import '../you/you.css';

const day = (iso: string) =>
  new Date(iso).toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric' });

/**
 * You (OS-218): the year in one sentence, the way to the screens under it, and then the time by sport,
 * the gear, the records, the physical data, the look and the preferences. The account (sign-in methods
 * with passkeys) is in Settings.
 */
export function Profile() {
  const me = useQuery(meQuery(api));
  const summary = useQuery(profileSummaryQuery(api));
  const ai = useQuery({ ...aiStatusQuery(api), retry: false });
  const [params] = useSearchParams();
  const [editing, setEditing] = useState(false);

  // You's old tabs each have their own page now.
  const tab = params.get('tab');
  const moved: Record<string, string> = {
    goals: '/goals',
    estimates: '/estimates',
    gear: '/gear',
    account: '/settings/account',
  };
  if (tab && moved[tab]) return <Navigate to={moved[tab]} replace />;
  if (!me.data) return <PageSkeleton />;

  const links: { to: string; icon: MaterialIconName; label: string }[] = [
    { to: '/stats', icon: 'bar_chart', label: t('nav.stats') },
    { to: '/estimates', icon: 'speed', label: t('stats.estimates') },
    ...(ai.data?.available && ai.data.enabled
      ? [{ to: '/coach', icon: 'wand_stars' as const, label: t('coach.title') }]
      : []),
    { to: '/gear', icon: 'footprint', label: t('gear.title') },
    { to: '/settings/import', icon: 'upload', label: t('import.title') },
    { to: '/settings/account', icon: 'account_circle', label: t('profile.tab.account') },
    { to: '/settings', icon: 'settings', label: t('nav.settings') },
  ];
  return (
    <>
      <div className="todaypage youpage">
        <div className="wrap">
          <Header me={me.data} summary={summary.data} onEdit={() => setEditing(true)} />
          <nav className="asks" aria-label={t('nav.you')}>
            {links.map((link) => (
              <Link key={link.to} to={link.to}>
                <MaterialIcon name={link.icon} />
                {link.label}
              </Link>
            ))}
          </nav>
          <div className="questions">
            {summary.data ? (
              <BySport summary={summary.data} />
            ) : (
              summary.isPending && (
                <Pulse>
                  <CardSkeleton lines={5} />
                </Pulse>
              )
            )}
            <GearInUse />
            {summary.data && <Records summary={summary.data} />}
            <Physical me={me.data} onEdit={() => setEditing(true)} />
            <section className="col">
              <h2>{t('settings.appearance')}</h2>
              <ThemePicker />
            </section>
            <Preferences />
          </div>
        </div>
      </div>
      {editing && (
        <Modal title={t('profile.edit')} onClose={() => setEditing(false)}>
          <EditProfile me={me.data} onDone={() => setEditing(false)} />
        </Modal>
      )}
    </>
  );
}

/** The year in hours; without an hour of it yet, the name. */
function Header({ me, summary, onEdit }: { me: Me; summary?: ProfileSummary; onEdit: () => void }) {
  const prefs = usePrefs();
  const whole = useWhole();
  const total = (summary?.this_year ?? []).reduce(
    (sum, s) => ({
      count: sum.count + s.count,
      distance: sum.distance + s.distance_m,
      time: sum.time + s.moving_s,
      ascent: sum.ascent + s.ascent_m,
    }),
    { count: 0, distance: 0, time: 0, ascent: 0 },
  );
  const name = me.display_name ?? me.email;
  const hours = Math.floor(total.time / 3600);
  const who = hours > 0 ? [name, me.location].filter(Boolean).join(', ') : me.location;
  const lead = [
    who && `${who}.`,
    total.count > 0 &&
      t('you.year', {
        count: total.count,
        distance: whole(total.distance),
        ascent: formatters(prefs).elevation(total.ascent),
      }),
    summary && summary.streak_weeks > 0 && t('today.streak', { count: summary.streak_weeks }),
  ].filter(Boolean);
  return (
    <header className="youtop">
      <div>
        <h1>{summary && hours > 0 ? t('you.title', { hours, year: summary.year }) : name}</h1>
        {lead.length > 0 && <p>{lead.join(' ')}</p>}
      </div>
      <button type="button" onClick={onEdit}>
        {t('profile.edit')}
      </button>
    </header>
  );
}

function EditProfile({ me, onDone }: { me: Me; onDone: () => void }) {
  const queryClient = useQueryClient();
  const [form, setForm] = useState({
    display_name: me.display_name ?? '',
    location: me.location ?? '',
    birth_date: me.birth_date ?? '',
    sex: me.sex ?? '',
    weight_kg: me.weight_kg?.toString() ?? '',
    height_cm: me.height_cm?.toString() ?? '',
  });
  const [sports, setSports] = useState<Sport[]>(me.sports ?? []);
  const save = useMutation({
    mutationFn: async () => {
      const { data, error } = await api.PATCH('/api/auth/me', {
        body: {
          ...(form.display_name.trim() ? { display_name: form.display_name.trim() } : {}),
          location: form.location.trim() || null,
          birth_date: form.birth_date || null,
          sex: (form.sex || null) as Me['sex'],
          weight_kg: form.weight_kg ? Number(form.weight_kg) : null,
          height_cm: form.height_cm ? Number(form.height_cm) : null,
          sports,
        },
      });
      if (!data) throw new Error(String((error as { detail?: unknown } | undefined)?.detail ?? ''));
      return data;
    },
    onSuccess: (data) => {
      queryClient.setQueryData(queryKeys.me, data);
      // A new weight is today's weighing on the server (OS-1009): the history shows it at once.
      if (data.weight_kg !== me.weight_kg)
        void queryClient.invalidateQueries({ queryKey: weightQuery(api).queryKey });
      onDone();
    },
  });
  const field = (name: keyof typeof form) => ({
    value: form[name],
    onChange: (e: { target: { value: string } }) => setForm({ ...form, [name]: e.target.value }),
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    save.mutate();
  };
  return (
    <form className="editprofile" onSubmit={submit}>
      <div className="fields">
        <label className="field">
          <b>{t('profile.name')}</b>
          <input {...field('display_name')} autoComplete="name" required maxLength={120} />
        </label>
        <label className="field">
          <b>{t('profile.location')}</b>
          <input {...field('location')} maxLength={120} />
        </label>
        <label className="field">
          <b>{t('profile.birth')}</b>
          <input type="date" {...field('birth_date')} />
        </label>
        <label className="field">
          <b>{t('profile.sex')}</b>
          <select {...field('sex')}>
            <option value="">{t('profile.sex.none')}</option>
            <option value="female">{t('profile.sex.female')}</option>
            <option value="male">{t('profile.sex.male')}</option>
            <option value="other">{t('profile.sex.other')}</option>
          </select>
        </label>
        <label className="field">
          <b>{t('profile.weight')}</b>
          <input type="number" step="0.1" min={20} max={300} inputMode="decimal" {...field('weight_kg')} />
        </label>
        <label className="field">
          <b>{t('profile.height')}</b>
          <input type="number" min={100} max={250} inputMode="numeric" {...field('height_cm')} />
        </label>
      </div>
      <h3 id="profile-sports">{t('welcome.you.sports')}</h3>
      <SportPicker labelledBy="profile-sports" value={sports} onChange={setSports} />
      {save.isError && (
        <p className="note" role="alert">
          {save.error.message || t('common.error')}
        </p>
      )}
      <div className="actions end">
        <button type="button" onClick={onDone}>
          {t('profile.cancel')}
        </button>
        <button type="submit" className="primary" disabled={save.isPending}>
          {t('settings.save')}
        </button>
      </div>
    </form>
  );
}

/** How you sign in (email, code, passkeys, Google) and signing out: Settings › Account (OS-914). */
export function Account({ me }: { me: Me }) {
  const signOut = useSignOut();

  return (
    <section className="panel">
      <CardTitle>{t('profile.signIn')}</CardTitle>
      <p>
        <b>{me.email}</b>
      </p>
      <p className="note">
        {t('profile.passwordTotp')}: {me.totp_enabled ? t('profile.on') : '—'}
      </p>
      <Passkeys />
      <Google me={me} />
      <div className="actions signout">
        <button type="button" onClick={() => void signOut()}>
          {t('nav.signOut')}
        </button>
      </div>
    </section>
  );
}

/** Link or unlink a Google account (OS-220), when this instance offers it. */
function Google({ me }: { me: Me }) {
  const queryClient = useQueryClient();
  const providers = useQuery({ ...providersQuery(api), retry: false });
  const [params] = useSearchParams();
  const unlink = useMutation({
    mutationFn: async () => {
      const { response } = await api.DELETE('/api/auth/google');
      if (!response.ok)
        throw new Error(response.status === 409 ? t('profile.googleNeedsOther') : t('common.error'));
    },
    onSuccess: () => queryClient.setQueryData(queryKeys.me, { ...me, google_linked: false }),
  });
  if (!providers.data?.google) return null;
  return (
    <>
      <h3>{t('profile.google')}</h3>
      {params.get('google') === 'error' && (
        <p className="note" role="alert">
          {t('profile.googleError')}
        </p>
      )}
      {me.google_linked ? (
        <div className="rows">
          <p className="note">{t('profile.googleLinked')}</p>
          <button type="button" onClick={() => unlink.mutate()} disabled={unlink.isPending}>
            {t('profile.googleUnlink')}
          </button>
          {unlink.isError && (
            <p className="note" role="alert">
              {unlink.error.message}
            </p>
          )}
        </div>
      ) : (
        <a className="button" href="/api/auth/google/start?mode=link">
          {t('profile.googleLink')}
        </a>
      )}
    </>
  );
}

function Passkeys() {
  const queryClient = useQueryClient();
  const passkeys = useQuery(passkeysQuery(api));
  const [message, setMessage] = useState('');
  const refresh = () => queryClient.invalidateQueries({ queryKey: passkeysQuery(api).queryKey });

  const add = useMutation({
    mutationFn: async () => {
      const { data } = await api.POST('/api/auth/passkeys/register/options');
      if (!data) throw new Error('options');
      const credential = (await navigator.credentials.create({
        publicKey: creationOptions(data.options),
      })) as PublicKeyCredential | null;
      if (!credential) throw new Error('cancelled');
      const done = await api.POST('/api/auth/passkeys/register', {
        body: { credential: attestationJson(credential), name: deviceName() },
      });
      if (!done.data) throw new Error('register');
    },
    onSuccess: () => {
      setMessage(t('profile.passkeyAdded'));
      void refresh();
    },
    onError: () => setMessage(t('profile.passkeyFailed')),
  });
  const remove = useMutation({
    mutationFn: async (id: number) => {
      const { response } = await api.DELETE('/api/auth/passkeys/{passkey_id}', {
        params: { path: { passkey_id: id } },
      });
      if (!response.ok)
        throw new Error(response.status === 409 ? t('profile.passkeyNeedsOther') : t('common.error'));
    },
    onSuccess: () => {
      setMessage('');
      void refresh();
    },
    onError: (error) => setMessage(error.message),
  });

  return (
    <>
      <h3>{t('profile.passkeys')}</h3>
      <p className="note">{t('profile.passkeysHelp')}</p>
      {passkeys.data?.length === 0 && <p className="note">{t('profile.noPasskeys')}</p>}
      <ul className="rows">
        {passkeys.data?.map((p) => (
          <li key={p.id}>
            <span>
              <b>{p.name}</b>
              <small className="note">
                {t('profile.passkeyMeta', {
                  created: day(p.created_at),
                  used: p.last_used_at
                    ? t('profile.lastUsed', { date: day(p.last_used_at) })
                    : t('profile.neverUsed'),
                })}
              </small>
            </span>
            <button type="button" onClick={() => remove.mutate(p.id)} disabled={remove.isPending}>
              {t('profile.removePasskey')}
            </button>
          </li>
        ))}
      </ul>
      {passkeysSupported() ? (
        <button type="button" onClick={() => add.mutate()} disabled={add.isPending}>
          {t('profile.addPasskey')}
        </button>
      ) : (
        <p className="note">{t('profile.passkeyUnsupported')}</p>
      )}
      {message && (
        <p className="note" role="status">
          {message}
        </p>
      )}
    </>
  );
}
