/** Activities before the first one: how they arrive, over the shape of the list to come. */
import type { Welcome } from '@zankup/core';
import { Link } from 'react-router';

import { t } from '../i18n';
import { MaterialIcon } from '../MaterialIcon';
import { bringFrom } from './bring';
import './empty.css';

export const EmptyFeed = ({ state }: { state: Welcome | undefined }) => (
  <>
    <h1>{t('empty.feed.title')}</h1>
    <p>{t(state?.garmin ? 'empty.feed.garmin' : 'empty.feed.lead')}</p>
    <div className="bandactions">
      <Link className="primary" to={bringFrom(state)}>
        <MaterialIcon name="upload" />
        {t('empty.bring')}
      </Link>
      <Link to="/routes">{t('empty.feed.repeats')}</Link>
    </div>
  </>
);

export const GhostRows = () => (
  <div className="ghostrows" aria-hidden="true">
    {[35, 26, 42, 30].map((width) => (
      <div key={width}>
        <i />
        <span>
          <b style={{ width: `${width}%` }} />
          <b style={{ width: `${width * 0.66}%` }} />
        </span>
        <b />
      </div>
    ))}
  </div>
);
