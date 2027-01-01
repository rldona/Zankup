/** Fitness's four questions, each answered in a sentence and a figure, with the way into its page. */
import {
  addDays,
  bucketValue,
  estimatesQuery,
  formatHoursMinutes,
  RACES,
  racePace,
  raceTime,
  sportsIn,
  SPORTS,
  valueOn,
  volumeQuery,
  volumeRange,
  weekAt,
  weekTitle,
  zoneScale,
  zonesQuery,
  type Bucket,
  type MessageKey,
} from '@zankup/core';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router';

import { api } from '../api';
import { More } from '../home/Columns';
import { neat } from '../home/neat';
import { locale, t } from '../i18n';
import { usePrefs } from '../prefs';
import { shortDate, usePredictions, useToday } from '../progress/fitness/data';
import { useFormat } from '../progress/more/data';
import { asSport, sportColour } from '../progress/volume/format';
import { CardSkeleton, Pulse } from '../Skeleton';
import { changeOf, ESTIMATE_ORDER, estimateValue } from '../stats/format';

const WEEKS = 12;
const time = (seconds: number) => neat(formatHoursMinutes(seconds));

const Waiting = () => (
  <Pulse>
    <CardSkeleton lines={5} />
  </Pulse>
);

/** How much: twelve weeks of time, a colour per sport (each opens its volume), against the usual week. */
export function HowMuch() {
  const today = useToday();
  const volume = useQuery(
    volumeQuery(api, { from: weekAt(WEEKS - 1, today), to: addDays(today, 1) }, 'week'),
  );
  const [picked, setPicked] = useState<number | null>(null);
  if (volume.isPending) return <Waiting />;
  const weeks = (volume.data ?? []) as Bucket[];
  const last = weeks.length - 1;
  const valueOf = (b: Bucket, sport: string | null) => bucketValue(b, 'time', sport, asSport);
  const totals = weeks.map((w) => valueOf(w, null));
  // The usual week: the finished ones, from the first with any training.
  const finished = totals.slice(0, -1);
  const from = finished.findIndex((v) => v > 0);
  const counted = from < 0 ? [] : finished.slice(from);
  const usual = counted.reduce((sum, v) => sum + v, 0) / Math.max(1, counted.length);
  const most = Math.max(...totals, usual, 1);
  if (!totals.some((v) => v > 0))
    return (
      <article className="col">
        <h2>{t('form.howMuch')}</h2>
        <p className="soft">{t('form.noVolume')}</p>
        <More to="/progress/volume">{t('form.openVolume')}</More>
      </article>
    );
  const sports = sportsIn(weeks, SPORTS, asSport);
  const week = picked == null ? undefined : weeks[picked];
  return (
    <article className="col">
      <h2>{t('form.howMuch')}</h2>
      <p className="soft">
        {week
          ? t('form.weekTime', {
              week: picked === last ? t('progress.thisWeek') : weekTitle(week.start, locale),
              time: time(totals[picked ?? 0] ?? 0),
            })
          : counted.length
            ? t('form.usual', { usual: time(usual), last: time(totals[last - 1] ?? 0) })
            : t('form.thisWeek', { time: time(totals[last] ?? 0) })}
      </p>
      <div
        className="weekbars"
        role="img"
        aria-label={`${t('progress.last12Weeks')}: ${totals.map(time).join(', ')}`}
        onPointerLeave={(event) => {
          // A finger leaves as it lifts: its week stays to be read, until it is tapped again.
          if (event.pointerType !== 'touch') setPicked(null);
        }}
      >
        {weeks.map((w, i) => (
          <div
            key={w.start}
            className={i === picked ? 'on' : i === last ? 'now' : undefined}
            onPointerEnter={(event) => setPicked(event.pointerType === 'touch' && i === picked ? null : i)}
          >
            {sports
              .map((s) => ({ s, v: valueOf(w, s) }))
              .filter(({ v }) => v > 0)
              .reverse()
              .map(({ s, v }) => (
                <i key={s} style={{ height: `${(v / most) * 100}%`, background: sportColour(s) }} />
              ))}
          </div>
        ))}
        {counted.length > 0 && <span style={{ bottom: `${(usual / most) * 100}%` }} />}
      </div>
      <p className="ends">
        <span>{weeks[0] ? shortDate(weeks[0].start) : ''}</span>
        <span>{t('progress.thisWeek')}</span>
      </p>
      <ul className="sportkey">
        {sports.map((s) => (
          <li key={s}>
            <Link to={`/progress/volume?sport=${s}`}>
              <i style={{ background: sportColour(s) }} aria-hidden="true" />
              {t(`sport.${asSport(s)}`)}
            </Link>
          </li>
        ))}
      </ul>
      <More to="/progress/volume">{t('form.openVolume')}</More>
    </article>
  );
}

/** What could be run today, and against three months ago. */
export function WhatToday() {
  const today = useToday();
  const imperial = usePrefs().units === 'imperial';
  const { byKind, isPending } = usePredictions();
  if (isPending) return <Waiting />;
  const before = addDays(today, -90);
  const races = RACES.flatMap((race) => {
    const history = byKind.get(race.kind) ?? [];
    const now = valueOn(history, today);
    if (now == null) return [];
    // Only against a prediction that was there by then.
    const old = (history[0]?.day ?? today) <= before ? valueOn(history, before) : null;
    return [{ ...race, now, change: old == null ? null : Math.round(now) - Math.round(old) }];
  });
  return (
    <article className="col">
      <h2>{t('form.whatToday')}</h2>
      {races.length === 0 ? (
        <p className="soft">{t('progress.noPredictions')}</p>
      ) : (
        <>
          <p className="soft">{t('form.whatTodayNote')}</p>
          <ul className="raceslist">
            {races.map((r) => (
              <li key={r.kind}>
                <span>
                  <b>{t(`progress.race.${r.kind}`)}</b>
                  <small>
                    {racePace(r.now, r.metres, imperial)} /{imperial ? 'mi' : 'km'}
                    {r.change != null &&
                      `, ${t(r.change === 0 ? 'form.raceSame' : r.change < 0 ? 'form.raceFaster' : 'form.raceSlower', { time: apart(r.change) })}`}
                  </small>
                </span>
                <strong>{raceTime(r.now)}</strong>
              </li>
            ))}
          </ul>
          <More to="/progress/predictions">{t('form.openPredictions')}</More>
        </>
      )}
    </article>
  );
}

/** 11 s, or 1:05 min from a minute up. */
const apart = (seconds: number) =>
  Math.abs(seconds) < 60
    ? `${Math.abs(seconds)} s`
    : `${raceTime(Math.abs(seconds))} ${Math.abs(seconds) < 3600 ? 'min' : 'h'}`;

/** How hard: each heart-rate zone's share of the last month, over the month before's. */
export function HowHard() {
  const today = useToday();
  const zones = useQuery(zonesQuery(api, 'hr', volumeRange('1m', today).current));
  if (zones.isPending) return <Waiting />;
  const shares = (seconds: number[]) => {
    const total = seconds.reduce((sum, s) => sum + s, 0);
    return total > 0 ? seconds.map((s) => (s / total) * 100) : null;
  };
  const now = shares(zones.data?.seconds ?? []);
  const before = shares(zones.data?.previous ?? []);
  const colours = zoneScale('hr', now?.length ?? 0);
  const easy = (s: number[]) => Math.round((s[0] ?? 0) + (s[1] ?? 0));
  const most = Math.max(1, ...(now ?? []), ...(before ?? []));
  const sentence = () => {
    if (!now) return t('progress.noZones');
    const share = easy(now);
    if (!before) return t('form.easy', { share });
    const old = easy(before);
    return t(share > old ? 'form.easyUp' : share < old ? 'form.easyDown' : 'form.easySame', {
      share,
      before: old,
    });
  };
  return (
    <article className="col">
      <h2>{t('form.howHard')}</h2>
      <p className="soft">{sentence()}</p>
      {now && (
        <ol className="zonebars">
          {now.map((share, i) => (
            <li key={i}>
              <b>Z{i + 1}</b>
              <span aria-hidden="true">
                <i style={{ width: `${(share / most) * 100}%`, background: colours[i] }} />
                {before && <i className="old" style={{ width: `${((before[i] ?? 0) / most) * 100}%` }} />}
              </span>
              <b>{Math.round(share)} %</b>
              {before && <small>{t('form.zoneBefore', { share: Math.round(before[i] ?? 0) })}</small>}
            </li>
          ))}
        </ol>
      )}
      <More to="/progress/zones">{t('form.openZones')}</More>
    </article>
  );
}

/** The thresholds everything else is measured with. */
export function Thresholds() {
  const format = useFormat();
  const estimates = useQuery(estimatesQuery(api));
  const by = new Map((estimates.data ?? []).map((e) => [e.kind, e]));
  const main = ESTIMATE_ORDER.flatMap((kind) => by.get(kind) ?? []);
  if (!main.length) return null;
  return (
    <section className="formpart">
      <h2>{t('form.thresholds')}</h2>
      <dl className="thresholds">
        {main.map((e) => (
          <div key={e.kind}>
            <dt>{t(`estimate.${e.kind}` as MessageKey)}</dt>
            <dd>{estimateValue(e.kind, e.value, format)}</dd>
            <dd className="soft">{changeOf(e, format)?.text}</dd>
          </div>
        ))}
      </dl>
      <More to="/estimates">{t('form.openEstimates')}</More>
    </section>
  );
}
