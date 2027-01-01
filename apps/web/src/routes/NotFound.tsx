import { Link } from 'react-router';

import { Broken } from '../empty/art';
import { EmptyBand } from '../empty/EmptyBand';
import { t } from '../i18n';
import { MaterialIcon } from '../MaterialIcon';

/** An address that leads nowhere, or an activity that is not there (any more). */
export const NotFound = () => (
  <div className="todaypage">
    <EmptyBand
      tall
      title={t('notFound.title')}
      lead={t('notFound.body')}
      art={<Broken />}
      actions={
        <>
          <Link className="primary" to="/">
            {t('notFound.home')}
          </Link>
          <Link to="/search">
            <MaterialIcon name="search" />
            {t('notFound.search')}
          </Link>
        </>
      }
    />
  </div>
);
