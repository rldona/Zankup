/** Activities as a list or as the training calendar: two screens, one switch over both. */
import { Link, useLocation } from 'react-router';

import { t } from '../i18n';
import { MaterialIcon } from '../MaterialIcon';
import './feed.css';

export function ViewSwitch() {
  const { pathname } = useLocation();
  const views = [
    { to: '/activities', icon: 'cards_stack', label: t('feed.viewList') },
    { to: '/stats/calendar', icon: 'calendar_month', label: t('stats.calendar') },
  ] as const;
  return (
    <nav className="viewswitch" aria-label={t('feed.view')}>
      {views.map((v) => (
        <Link key={v.to} to={v.to} aria-current={pathname === v.to ? 'page' : undefined}>
          <MaterialIcon name={v.icon} />
          {v.label}
        </Link>
      ))}
    </nav>
  );
}
