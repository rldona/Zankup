import type { Welcome } from '@zankup/core';
import { Link } from 'react-router';

import { Ahead } from '../empty/art';
import { bringFrom } from '../empty/bring';
import { EmptyBand } from '../empty/EmptyBand';
import { t } from '../i18n';
import { MaterialIcon } from '../MaterialIcon';
import { active, useSync } from '../sync';

/** The top of Today before the first activity: how to bring it, or how much of the history has arrived. */
export function Fresh({ state }: { state: Welcome }) {
  const { latest } = useSync();
  const garmin = active(latest) && latest?.trigger !== 'import';
  if (!garmin && !state.importing)
    return (
      <EmptyBand
        title={t('today.new')}
        lead={t(state.garmin ? 'empty.today.garmin' : 'empty.today.lead')}
        art={<Ahead />}
        actions={
          <Link className="primary" to={bringFrom(state)}>
            <MaterialIcon name="upload" />
            {t('empty.bring')}
          </Link>
        }
      />
    );
  const { window = null, windows = null } = (garmin && latest?.progress) || {};
  const share = window != null && windows != null && windows > 1 ? window / windows : null;
  return (
    <EmptyBand
      title={t('empty.today.coming')}
      lead={t(garmin ? 'empty.today.history' : 'empty.today.files')}
      art={<Ahead />}
    >
      <div className="arriving">
        {share != null && <progress value={share} aria-label={t('empty.today.progress')} />}
        <p>
          {share != null && `${Math.round(share * 100)} %. `}
          {t('empty.today.close')}
        </p>
      </div>
    </EmptyBand>
  );
}
