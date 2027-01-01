import { Link } from 'react-router';

import { t } from '../i18n';
import { MaterialIcon } from '../MaterialIcon';

/** Where health data can come from, while there is none. */
export function HealthSources({ garmin }: { garmin: boolean }) {
  return (
    <section className="todo">
      <h2>{t('empty.health.from')}</h2>
      <ul>
        <li>
          {garmin ? (
            <div>
              <MaterialIcon name="check" />
              <span>
                <b>Garmin</b>
                <small>{t('empty.health.garminOn')}</small>
              </span>
            </div>
          ) : (
            <Link to="/welcome?step=activities">
              <MaterialIcon name="key" />
              <span>
                <b>Garmin</b>
                <small>{t('empty.health.garmin')}</small>
              </span>
              <i className="go">{t('first.health.go')}</i>
            </Link>
          )}
        </li>
        <li>
          <div>
            <MaterialIcon name="devices" />
            <span>
              <b>Health Connect</b>
              <small>{t('empty.health.connect')}</small>
            </span>
          </div>
        </li>
        <li>
          <Link to="/settings/health">
            <MaterialIcon name="favorite" />
            <span>
              <b>Google Health</b>
              <small>{t('empty.health.google')}</small>
            </span>
            <i className="go">{t('empty.health.settings')}</i>
          </Link>
        </li>
      </ul>
    </section>
  );
}
