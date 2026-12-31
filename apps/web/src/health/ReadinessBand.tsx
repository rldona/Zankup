/** The readiness under the night: the score, what holds it back and the four parts it is made of. */
import { formatHoursMinutes, type HealthDay, type MessageKey } from '@zankup/core';

import { t } from '../i18n';
import { ZankupMark } from '../Mark';
import { InfoTip } from '../ui';
import { longDay } from './names';

/** From here up a part is not holding anything back. */
const FINE = 70;

type Part = { key: 'hrv' | 'resting_hr' | 'sleep' | 'form'; label: MessageKey; value: number; note?: string };

function partsOf(day: HealthDay, r: NonNullable<HealthDay['readiness']>): Part[] {
  const tsb = day.tsb == null ? undefined : Math.round(day.tsb);
  const all: [Part['key'], MessageKey, string | undefined][] = [
    ['hrv', 'home.hrv', day.hrv ? `${Math.round(day.hrv.value)} ms` : undefined],
    [
      'resting_hr',
      'health.pulse',
      day.resting_hr ? t('today.bpm', { value: Math.round(day.resting_hr.value) }) : undefined,
    ],
    ['sleep', 'health.sleep', day.sleep?.asleep_s ? formatHoursMinutes(day.sleep.asleep_s) : undefined],
    [
      'form',
      'today.freshness',
      tsb === undefined ? undefined : tsb > 0 ? `+${tsb}` : String(tsb).replace('-', '−'),
    ],
  ];
  return all.flatMap(([key, label, note]) => {
    const value = r[key];
    return value == null ? [] : [{ key, label, value, note }];
  });
}

export function ReadinessBand({ day, today }: { day: HealthDay | undefined; today: string }) {
  const r = day?.readiness;
  if (!day || !r)
    return (
      <section className="readyband">
        <div className="wrap">
          <h2>{t('health.readiness')}</h2>
          <p className="soft">{t('health.noReadiness')}</p>
        </div>
      </section>
    );
  const parts = partsOf(day, r);
  const lowest = parts.reduce<Part | undefined>(
    (low, p) => (!low || p.value < low.value ? p : low),
    undefined,
  );
  const weak = lowest && lowest.value < FINE ? lowest : undefined;
  return (
    <section className="readyband" aria-label={t('health.readiness')}>
      <div className="wrap">
        <div className="readyscore">
          <b>{r.score}</b>
          <div>
            <div className="readytitle">
              <h2>{t('health.readiness')}</h2>
              <ZankupMark label={t('health.zankupScore')} />
              <InfoTip text={t('health.readinessNote')} />
            </div>
            <p className="soft">
              {day.day !== today
                ? t('health.readyOn', { day: longDay(day.day) })
                : weak
                  ? t(`health.weak.${weak.key}`)
                  : t('health.weak.none')}
            </p>
          </div>
        </div>
        <dl>
          {parts.map((p) => (
            <div key={p.key} className={p === weak ? 'weak' : undefined}>
              <dt>
                {t(p.label)} {p.note && <small>{p.note}</small>}
              </dt>
              <dd>{p.value}</dd>
              <dd className="todaybar" aria-hidden="true">
                <i style={{ width: `${Math.max(0, Math.min(100, p.value))}%` }} />
              </dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}
