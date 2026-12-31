/** The gear in use with what is left of it: the usual ones first, then those used last. */
import { gearQuery } from '@zankup/core';
import { useQuery } from '@tanstack/react-query';

import { api } from '../api';
import { More } from '../home/Columns';
import { t } from '../i18n';
import { gearLeft, gearModel } from './gear';
import { useWhole } from './whole';

const SHOWN = 4;

export function GearInUse() {
  const gear = useQuery(gearQuery(api));
  const whole = useWhole();
  if (!gear.data) return null;
  const used = gear.data
    .filter((g) => !g.retired)
    .sort(
      (a, b) =>
        Number(b.habitual) - Number(a.habitual) || (b.last_used ?? '').localeCompare(a.last_used ?? ''),
    )
    .slice(0, SHOWN);
  return (
    <section className="col">
      <h2>{t('you.gear')}</h2>
      {used.length === 0 ? (
        <p className="soft">{t('you.noGear')}</p>
      ) : (
        <ul className="yougear">
          {used.map((g) => (
            <li key={g.id} className={g.over_limit ? 'over' : undefined}>
              <p>
                <span>
                  <b>{g.name}</b> <span className="soft">{gearModel(g)}</span>
                </span>
                <b>{whole(g.distance_m)}</b>
              </p>
              {g.limit_m && (
                <div className="todaybar" aria-hidden="true">
                  <i style={{ width: `${Math.min(100, (g.distance_m / g.limit_m) * 100)}%` }} />
                </div>
              )}
              <small>{gearLeft(g, whole)}</small>
            </li>
          ))}
        </ul>
      )}
      <More to="/gear">{t('you.openGear')}</More>
    </section>
  );
}
