import { isoDay, keysQuery } from '@zankup/core';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, Navigate } from 'react-router';

import { api } from '../api';
import { Ahead, Broken } from '../empty/art';
import { EmptyBand } from '../empty/EmptyBand';
import { locale, t } from '../i18n';
import { GARMIN_KEYS } from '../import/links';
import { PageSkeleton } from '../Skeleton';
import { keyRejected, useSync } from '../sync';
import { KeyForm, Out } from '../welcome/KeyForm';

/**
 * Garmin stopped syncing because it no longer takes the key, as happens when it expires: how to get
 * another, and syncing again at once. With a key that works there is nothing to do here.
 */
export function GarminKey() {
  const { runs, loading } = useSync();
  const keys = useQuery({ ...keysQuery(api), retry: false });
  if (loading || keys.isPending) return <PageSkeleton cards={1} />;
  const expired = keys.data?.find((k) => k.name === 'garmin')?.expires_on;
  return (
    <Renew
      stopped={keyRejected(runs)}
      expired={expired && expired <= isoDay(new Date()) ? expired : undefined}
    />
  );
}

function Renew({ stopped, expired }: { stopped: boolean; expired: string | undefined }) {
  // As it was on opening: a sync that starts by itself does not take the form away while it is filled in.
  const [first] = useState({ stopped, expired });
  const [saved, setSaved] = useState(false);
  const { start } = useSync();
  if (!first.stopped) return <Navigate to="/sync" replace />;
  if (saved)
    return (
      <div className="todaypage">
        <EmptyBand
          tall
          title={t(start.isError ? 'renew.saved' : 'renew.done')}
          lead={start.isError ? start.error.message : t('renew.doneLead')}
          alert={start.isError}
          art={<Ahead />}
          actions={
            <>
              {start.isError && (
                <button type="button" className="primary" onClick={() => start.mutate(false)}>
                  {t('sync.now')}
                </button>
              )}
              <Link className={start.isError ? undefined : 'primary'} to="/">
                {t('notFound.home')}
              </Link>
            </>
          }
        />
      </div>
    );
  const date =
    first.expired &&
    new Date(`${first.expired}T12:00:00`).toLocaleDateString(locale, {
      day: 'numeric',
      month: 'long',
      ...(first.expired.startsWith(String(new Date().getFullYear())) ? {} : { year: 'numeric' }),
    });
  return (
    <div className="todaypage">
      <EmptyBand
        title={t('renew.title')}
        lead={`${date ? t('renew.expired', { date }) : t('renew.rejected')} ${t('renew.nothingLost')}`}
        art={<Broken />}
      />
      <div className="wrap todaybody renew">
        <section>
          <h2>{t('renew.how')}</h2>
          <ol>
            <li>{t('welcome.garmin.step1')}</li>
            <li>{t('welcome.garmin.step2')}</li>
            <li>{t('welcome.garmin.step3')}</li>
          </ol>
          <Out href={GARMIN_KEYS}>{t('welcome.garmin.open')}</Out>
        </section>
        <section>
          <KeyForm
            name="garmin"
            label={t('welcome.garmin.key')}
            submit={t('renew.submit')}
            onSaved={() => {
              setSaved(true);
              start.mutate(false);
            }}
          />
        </section>
      </div>
    </div>
  );
}
