/** What You keeps about the person and how they want it: the physical data, the units and the sources. */
import { ageOn, settingsQuery, sourcesQuery, type Me, type MessageKey, type Preferences } from '@zankup/core';
import { useQuery } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';

import { api } from '../api';
import { More } from '../home/Columns';
import { locale, t } from '../i18n';
import { MaterialIcon } from '../MaterialIcon';
import { DESKTOP } from '../media';
import { useSaveSettings } from '../settings';
import { useSignOut } from '../signin/useSignOut';

const HIDDEN_KEY = 'zankup-physical-hidden';

/**
 * Whether the physical data start hidden: as left in this browser, else hidden on a large screen (where
 * others may see it, docs/prototypes/web) and shown on a phone, as the app.
 */
function readHidden(): boolean {
  const large = typeof matchMedia !== 'undefined' && matchMedia(DESKTOP).matches;
  try {
    const stored = localStorage.getItem(HIDDEN_KEY);
    return stored === null ? large : stored === '1';
  } catch {
    return large;
  }
}

function writeHidden(hidden: boolean) {
  try {
    localStorage.setItem(HIDDEN_KEY, hidden ? '1' : '0');
  } catch {
    // Storage blocked: hidden for this page only.
  }
}

export function Physical({ me, onEdit }: { me: Me; onEdit: () => void }) {
  const [today] = useState(() => new Date());
  const [hidden, setHidden] = useState(readHidden);
  const settings = useQuery(settingsQuery(api));
  const age = me.birth_date ? ageOn(me.birth_date, today) : null;
  const hrMax = settings.data?.hr_max ?? settings.data?.hr_max_estimate;
  const figures: [MessageKey, string][] = [];
  if (age != null) figures.push(['profile.age', t('profile.years', { count: age })]);
  if (me.sex) figures.push(['profile.sex', t(`profile.sex.${me.sex}`)]);
  if (me.weight_kg) figures.push(['weight.title', `${me.weight_kg.toLocaleString(locale)} kg`]);
  if (me.height_cm) figures.push(['you.height', `${me.height_cm} cm`]);
  // Shown, its own field says it.
  if (hidden && hrMax) figures.push(['settings.hrMax', '']);
  const label = t(hidden ? 'profile.showPhysical' : 'profile.hidePhysical');
  return (
    <section className="col">
      <div className="youhead">
        <h2>{t('profile.physical')}</h2>
        {/* As on the app: an eye hides what you would rather not show (age, weight…), and remembers it. */}
        <button
          type="button"
          className="iconbtn"
          aria-label={label}
          title={label}
          aria-pressed={hidden}
          onClick={() => {
            writeHidden(!hidden);
            setHidden(!hidden);
          }}
        >
          <MaterialIcon name={hidden ? 'visibility_off' : 'visibility'} />
        </button>
      </div>
      {figures.length > 0 ? (
        <dl className="youfigs">
          {figures.map(([name, value]) => (
            <div key={name}>
              <dt>{t(name)}</dt>
              <dd className={hidden ? 'masked' : undefined}>{hidden ? '•••' : value}</dd>
            </div>
          ))}
        </dl>
      ) : (
        <>
          <p className="soft">{t('you.noPhysical')}</p>
          <button type="button" className="golink" onClick={onEdit}>
            {t('you.addPhysical')}
            <MaterialIcon name="chevron_right" />
          </button>
        </>
      )}
      {!hidden && settings.data && <HrMax settings={settings.data} />}
    </section>
  );
}

function HrMax({ settings }: { settings: Preferences }) {
  const save = useSaveSettings();
  // What is being typed; null while it is the saved value.
  const [typed, setTyped] = useState<string | null>(null);
  const saved = settings.hr_max?.toString() ?? '';
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const value = (typed ?? saved).trim();
    save.mutate({ hr_max: value ? Number(value) : null }, { onSuccess: () => setTyped(null) });
  };
  return (
    <form className="youhr" onSubmit={submit}>
      <label htmlFor="you-hrmax">{t('settings.hrMax')}</label>
      <div>
        <input
          id="you-hrmax"
          type="number"
          inputMode="numeric"
          min={100}
          max={240}
          aria-describedby="you-hrnote"
          placeholder={settings.hr_max_estimate?.toString() ?? ''}
          value={typed ?? saved}
          onChange={(e) => {
            save.reset();
            setTyped(e.target.value);
          }}
        />
        <button type="submit" className="primary" disabled={save.isPending}>
          {t('settings.save')}
        </button>
      </div>
      <p id="you-hrnote" className="soft" role="status">
        {save.isError
          ? t('common.error')
          : settings.hr_max
            ? `${save.isSuccess ? `${t('settings.saved')}. ` : ''}${t('you.hrSet', { value: settings.hr_max })}`
            : settings.hr_max_estimate
              ? t('you.hrEstimate', { value: settings.hr_max_estimate })
              : t('settings.hrHelpNone')}
      </p>
    </form>
  );
}

export function Preferences() {
  const settings = useQuery(settingsQuery(api));
  const sources = useQuery(sourcesQuery(api));
  const save = useSaveSettings();
  const signOut = useSignOut();
  const garmin = sources.data?.find((s) => s.kind === 'garmin');
  const units = settings.data?.units;
  return (
    <section className="col youprefs">
      <h2>{t('you.preferences')}</h2>
      <h3 id="you-units">{t('settings.units')}</h3>
      <div className="fitranges" role="group" aria-labelledby="you-units">
        {(['metric', 'imperial'] as const).map((u) => (
          <button key={u} type="button" aria-pressed={units === u} onClick={() => save.mutate({ units: u })}>
            {t(`settings.${u}`)}
          </button>
        ))}
      </div>
      {save.isError && (
        <p className="soft" role="alert">
          {t('common.error')}
        </p>
      )}
      <h3>{t('profile.sources')}</h3>
      {garmin && (
        <p>
          {t('settings.garmin')}.{' '}
          <span className="soft">
            {garmin.last_sync_at
              ? t('settings.lastSync', {
                  date: new Date(garmin.last_sync_at).toLocaleString(locale, {
                    dateStyle: 'medium',
                    timeStyle: 'short',
                  }),
                })
              : t('settings.never')}
          </span>
        </p>
      )}
      <More to="/settings/import">{t('you.import')}</More>
      <button type="button" className="golink" onClick={() => void signOut()}>
        {t('nav.signOut')}
        <MaterialIcon name="chevron_right" />
      </button>
    </section>
  );
}
