import { useEffect } from 'react';
import { Link, useRouteError } from 'react-router';

import { Broken } from '../empty/art';
import { EmptyBand } from '../empty/EmptyBand';
import { Lone } from '../empty/Lone';
import { t } from '../i18n';
import { MaterialIcon } from '../MaterialIcon';
import { useOnline } from '../offline';

/**
 * What a screen shows when it throws: a short message and a way out, instead of React Router's
 * developer page. Inside the frame, the header and tab bar stay usable; `lone` is outside it. Without a
 * connection, the usual reason is a screen never opened before on this device.
 */
export function AppError({ lone = false }: { lone?: boolean }) {
  const error = useRouteError();
  const online = useOnline();
  useEffect(() => {
    console.error(error);
  }, [error]);
  const band = (
    <EmptyBand
      tall
      alert
      title={t(online ? 'error.title' : 'error.offline')}
      lead={t(online ? 'error.body' : 'error.offlineBody')}
      art={<Broken />}
      actions={
        <>
          <button type="button" className="primary" onClick={() => location.reload()}>
            <MaterialIcon name="refresh" />
            {t('error.reload')}
          </button>
          <Link to="/activities">{t('error.home')}</Link>
        </>
      }
    />
  );
  return lone ? <Lone>{band}</Lone> : <div className="todaypage">{band}</div>;
}
