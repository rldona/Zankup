/** The foot of Today: a question for the Coach (when it is on) and what is worth a look. */
import {
  aiStatusQuery,
  gearQuery,
  settingsQuery,
  syncsQuery,
  type MaterialIcon as MaterialIconName,
  type Welcome,
} from '@zankup/core';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';

import { api } from '../api';
import { t } from '../i18n';
import { MaterialIcon } from '../MaterialIcon';
import type { Format } from '../progress/more/data';
import { keyRejected } from '../sync';
import { More } from './Columns';
import { neat } from './neat';

const QUESTIONS = ['coach.suggestion.3', 'coach.suggestion.1'] as const;

type Notice = { key: string; to: string; icon: MaterialIconName; title: string; note: string };

/** What needs the person: gear past its limit, a failed sync, no max heart rate, no health source. */
function useNotices(format: Format, state: Welcome | undefined): Notice[] {
  const gear = useQuery(gearQuery(api));
  const settings = useQuery({ ...settingsQuery(api), staleTime: 60_000 });
  const syncs = useQuery(syncsQuery(api));
  const out: Notice[] = [];
  if (keyRejected(syncs.data ?? []))
    out.push({
      key: 'sync',
      to: '/garmin-key',
      icon: 'cloud_off',
      title: t('renew.title'),
      note: t('renew.note'),
    });
  else if (syncs.data?.find((r) => r.trigger !== 'import')?.status === 'error')
    out.push({
      key: 'sync',
      to: '/sync',
      icon: 'cloud_sync',
      title: t('nav.syncFailed'),
      note: t('today.syncFailedNote'),
    });
  for (const g of gear.data ?? [])
    if (g.over_limit && !g.retired && g.limit_m)
      out.push({
        key: `gear-${g.id}`,
        to: '/gear',
        icon: g.kind === 'bike' ? 'directions_bike' : 'footprint',
        title: t('today.gearOver', { name: g.name }),
        note: t('today.gearOverNote', {
          distance: neat(format.distance(g.distance_m)),
          limit: neat(format.distance(g.limit_m)),
        }),
      });
  if (settings.data && settings.data.hr_max == null)
    out.push({
      key: 'hr',
      to: '/settings/heart',
      icon: 'ecg_heart',
      title: t('today.noHrMax'),
      note: settings.data.hr_max_estimate
        ? t('today.hrMaxHighest', { value: settings.data.hr_max_estimate })
        : t('today.noHrMaxNote'),
    });
  if (state?.health === false)
    out.push({
      key: 'health',
      to: '/settings/health',
      icon: 'favorite',
      title: t('today.noHealth'),
      note: t('today.noHealthNote'),
    });
  return out.slice(0, 4);
}

export function Band({ format, state }: { format: Format; state: Welcome | undefined }) {
  const ai = useQuery({ ...aiStatusQuery(api), retry: false });
  const coach = !!(ai.data?.available && ai.data.enabled);
  const notices = useNotices(format, state);
  if (!coach && !notices.length) return null;
  return (
    <div className="band">
      <div className="wrap bandgrid">
        {coach && (
          <section className="col" aria-labelledby="ask-coach">
            <h2 id="ask-coach">{t('today.askCoach')}</h2>
            <p className="soft">{t('today.askCoachNote')}</p>
            <div className="asks">
              {QUESTIONS.map((key) => (
                <Link key={key} to="/coach" state={{ ask: t(key) }}>
                  {t(key)}
                </Link>
              ))}
            </div>
            <More to="/coach">{t('today.openCoach')}</More>
          </section>
        )}
        {notices.length > 0 && (
          <section className="col" aria-labelledby="to-review">
            <h2 id="to-review">{t('today.review')}</h2>
            <ul className="notices">
              {notices.map((n) => (
                <li key={n.key}>
                  <Link to={n.to}>
                    <MaterialIcon name={n.icon} />
                    <span>
                      <b>{n.title}</b>
                      <small>{n.note}</small>
                    </span>
                    <MaterialIcon name="chevron_right" />
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </div>
  );
}
