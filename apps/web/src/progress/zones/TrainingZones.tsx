/**
 * Training zones on Progress (OS-1004), as the app's: the row says where most of the last month's time
 * went (heart rate, every sport); the page has the zones in full for 7 days to a year, every sport or
 * one, each kind in one hue from light to dark (ZONE_SCALES: heart rate, pace, power), the zone with
 * most time, how its share moved and a sentence on what moved most. The pencil opens the zones'
 * settings.
 */
import {
  changeText,
  defaultZoneKind,
  glance,
  paceRange,
  PROGRESS_RANGES,
  shareChange,
  SPORTS,
  topZone,
  volumeRange,
  zoneKinds,
  zoneRange,
  zoneScale,
  zonesQuery,
  type ProgressRange,
  type ZoneKind,
} from '@zankup/core';
import { useQuery } from '@tanstack/react-query';
import { useState, type CSSProperties } from 'react';
import { Link } from 'react-router';

import { api } from '../../api';
import { t } from '../../i18n';
import { MaterialIcon } from '../../MaterialIcon';
import { usePrefs } from '../../prefs';
import { Bone } from '../../Skeleton';
import { InfoTip } from '../../ui';
import { Change, IndicatorRow, IndicatorSkeleton } from '../rows';
import { asSport, longDate, useToday } from './data';

const KIND_LABEL = {
  hr: 'progress.heartRate',
  power: 'progress.power',
  pace: 'progress.pace',
} as const;

/** A change in points of share, a neutral fact: ▲ 4 % or ▼ 3 %. */
function ShareChange({ points }: { points: number }) {
  return <Change up={points >= 0}>{Math.abs(points)} %</Change>;
}

export function ZonesCard() {
  const today = useToday();
  const { current } = volumeRange('1m', today);
  const zones = useQuery(zonesQuery(api, 'hr', current));
  if (zones.isPending) return <IndicatorSkeleton />;
  const seconds = zones.data?.seconds ?? [];
  const top = topZone(seconds);
  const change = top ? shareChange(seconds, zones.data?.previous ?? [], top.index) : null;
  const value = top ? t('progress.zonesTop', { share: top.share, zone: top.index + 1 }) : '–';
  return (
    <IndicatorRow
      to="/progress/zones"
      name={t('progress.zones')}
      note={top ? t('progress.lastMonth') : t('progress.noZones')}
      value={value}
      change={change ? <ShareChange points={change} /> : undefined}
      // The time in each zone, Z1 to Z5.
      values={seconds}
      label={`${t('progress.zones')}: ${value}`}
    />
  );
}

/** The zones in full, the highest on top: each one's time as a bar (it slides to a new time), the range. */
function ZoneRows({ kind, seconds, bounds }: { kind: ZoneKind; seconds: number[]; bounds: number[] }) {
  const imperial = usePrefs().units === 'imperial';
  const colours = zoneScale(kind, seconds.length);
  const most = Math.max(1, ...seconds);
  const unit = kind === 'hr' ? t('progress.bpm') : 'W';
  // Pace zones come as speeds (m/s): written as paces, the fast ones on top.
  const range = (i: number) =>
    !bounds.length
      ? ''
      : kind === 'pace'
        ? `${paceRange(bounds, i, imperial ? 1609.344 : 1000).replace(/ /g, '')} /${imperial ? 'mi' : 'km'}`
        : `${zoneRange(bounds, i)} ${unit}`;
  return (
    <ol className="pz-rows">
      {seconds
        .map((s, i) => ({ s, i }))
        .reverse()
        .map(({ s, i }) => (
          <li key={i} title={`Z${i + 1} · ${changeText(s)}${range(i) ? ` · ${range(i)}` : ''}`}>
            <b>Z{i + 1}</b>
            <span className="pz-track">
              <i
                style={
                  { '--w': `${Math.max(1, (s / most) * 100)}%`, background: colours[i] } as CSSProperties
                }
              />
            </span>
            <b className="num pz-time">{changeText(s)}</b>
            <span className="num pz-range">{range(i)}</span>
          </li>
        ))}
    </ol>
  );
}

/** The sports to filter the zones by: "Other" is left out, a mix with nothing to compare. */
const ZONE_SPORTS = SPORTS.filter((s) => s !== 'other');

export function ZonesPage() {
  const today = useToday();
  const [sport, setSport] = useState<string | null>(null);
  const [chosen, setKind] = useState<ZoneKind>('hr');
  // Only the zones the sport has (a run: HR and pace; a ride: HR and power; the rest: HR).
  const kinds = zoneKinds(sport);
  const kind = kinds.includes(chosen) ? chosen : 'hr';
  const [range, setRange] = useState<ProgressRange>('1m');
  const { current } = volumeRange(range, today);
  // While a new range or sport loads, the zones shown stay (of the same kind) and the bars slide to
  // the new times, with no skeleton in between.
  const zones = useQuery({
    ...zonesQuery(api, kind, current, sport ? [sport] : undefined),
    placeholderData: (before) => (before?.kind === kind ? before : undefined),
  });
  const loaded = zones.data != null && !zones.isPlaceholderData;
  const seconds = zones.data?.seconds ?? Array<number>(kind === 'power' ? 7 : 5).fill(0);
  const previous = zones.data?.previous ?? [];
  const top = topZone(seconds);
  const change = top ? shareChange(seconds, previous, top.index) : null;
  const note = glance(seconds, previous);
  const pick = (s: string | null) => {
    setSport(s);
    // Each sport opens on its own zones: a run on pace, a ride on power.
    setKind(defaultZoneKind(s));
  };

  return (
    <section className="page pz-page">
      <div className="titlebar">
        <h1>{t('progress.zones')}</h1>
        <div className="pactions">
          <div className="seg" role="radiogroup" aria-label={t('progress.filterSport')}>
            {[null, ...ZONE_SPORTS].map((s) => (
              <button
                key={s ?? 'all'}
                type="button"
                role="radio"
                aria-checked={s === sport}
                onClick={() => pick(s)}
              >
                {s ? t(`sport.${asSport(s)}`) : t('progress.all')}
              </button>
            ))}
          </div>
          <Link
            to="/settings/heart"
            className="iconbtn"
            aria-label={t('progress.editZones')}
            title={t('progress.editZones')}
          >
            <MaterialIcon name="edit" />
          </Link>
          <InfoTip text={t('progress.zonesInfo')} />
        </div>
      </div>
      <div className="plead">
        <div>
          <h2 className="hero num pz-hero">
            {top ? (
              t('progress.zonesTopLong', { share: top.share, zone: top.index + 1 })
            ) : zones.data || zones.isError ? (
              t('progress.noZones')
            ) : (
              <Bone width={220} height={36} />
            )}
          </h2>
          <span className="note">
            {longDate(current.from)} – {t('progress.today')}
          </span>
        </div>
        {change != null && change !== 0 && (
          <div className="pright">
            <ShareChange points={change} />
            <div className="note">{t('progress.vsBefore')}</div>
          </div>
        )}
      </div>
      {kinds.length > 1 && (
        <div className="seg pz-kinds" role="group" aria-label={t('progress.zones')}>
          {kinds.map((k) => (
            <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(k)}>
              {t(KIND_LABEL[k])}
            </button>
          ))}
        </div>
      )}
      <ZoneRows kind={kind} seconds={seconds} bounds={zones.data?.bounds ?? []} />
      {loaded && kind === 'power' && !zones.data?.bounds.length && (
        <p className="pfoot">{t('progress.noFtp')}</p>
      )}
      {loaded && kind === 'pace' && !zones.data?.bounds.length && (
        <p className="pfoot">{t('progress.noThreshold')}</p>
      )}
      <div className="pcontrols">
        <div className="seg" role="group" aria-label={t('progress.filters')}>
          {PROGRESS_RANGES.map((r) => (
            <button key={r} type="button" aria-pressed={r === range} onClick={() => setRange(r)}>
              {t(`progress.range.${r}`)}
            </button>
          ))}
        </div>
      </div>
      {note && (
        <section className="pglance" aria-labelledby="pz-glance">
          <h2 id="pz-glance">{t('progress.zonesGlance')}</h2>
          <p>
            {t(note.up ? 'progress.zoneUp' : 'progress.zoneDown', {
              zone: note.zone + 1,
              percent: note.percent,
              since: t(`progress.zoneSince.${range}`),
            })}{' '}
            {t(`progress.zoneAdvice.${note.band}.${note.up ? 'up' : 'down'}`)}
          </p>
        </section>
      )}
    </section>
  );
}
