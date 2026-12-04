import { Link } from 'react-router';

import { t } from '../i18n';
import { EventsList } from '../stats/panels';
import '../stats/stats.css';

/** Notifications (OS-916), from the bell in Home's header, as the app's screen. */
export function Notifications() {
  return (
    <section className="page you notifications">
      <div className="titlebar">
        <h1>{t('home.notifications')}</h1>
        <Link className="btnlink" to="/settings/notifications">
          {t('notifications.configure')}
        </Link>
      </div>
      <EventsList />
    </section>
  );
}
