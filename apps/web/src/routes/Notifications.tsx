import { eventsQuery, formatters } from '@zankup/core';
import { useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { Link } from 'react-router';

import { api } from '../api';
import '../form/form.css';
import { More } from '../home/Columns';
import '../home/home.css';
import { locale, t } from '../i18n';
import { MaterialIcon } from '../MaterialIcon';
import { Choices } from '../notices/Choices';
import { ICONS, KINDS, noticesOf, type Kind, type Notice } from '../notices/data';
import '../notices/notices.css';
import { usePrefs } from '../prefs';
import { PageSkeleton } from '../Skeleton';

const sameYear = (at: Date) => at.getFullYear() === new Date().getFullYear();

const shortDay = (at: Date) =>
  at.toLocaleDateString(locale, {
    day: 'numeric',
    month: 'short',
    ...(sameYear(at) ? {} : { year: 'numeric' }),
  });

/** "lunes 28 de diciembre": the day in full, with no comma after the weekday. */
const fullDay = (at: Date) =>
  at
    .toLocaleDateString(locale, {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      ...(sameYear(at) ? {} : { year: 'numeric' }),
    })
    .replace(',', '');

/**
 * Notifications (OS-916), from the bell in the header: the latest thing the engine noticed on the band,
 * all of them under it by kind, and what to be told about.
 */
export function Notifications() {
  const prefs = usePrefs();
  const format = useMemo(() => formatters(prefs), [prefs]);
  const events = useQuery(eventsQuery(api));
  if (events.isPending) return <PageSkeleton cards={2} />;
  const notices = noticesOf(events.data ?? [], format);
  const latest = notices[0];
  return (
    <div className="todaypage noticespage">
      <section className="hero">
        <div className="wrap">
          {latest ? (
            <Latest notice={latest} />
          ) : (
            <div className="herotext">
              <h1>{t(events.isError ? 'home.notifications' : 'notices.none')}</h1>
              {events.isError ? (
                <p className="lead" role="alert">
                  {t('common.error')}
                </p>
              ) : (
                <p className="lead">{t('notices.noneLead')}</p>
              )}
            </div>
          )}
        </div>
      </section>
      <div className="wrap todaybody noticesbody">
        {latest && <List notices={notices} />}
        <Choices />
      </div>
    </div>
  );
}

function Latest({ notice }: { notice: Notice }) {
  return (
    <div className="latest">
      <div className="herotext">
        <p className="herodate">{t('notices.latest', { date: fullDay(notice.at) })}</p>
        <h1>{notice.title}</h1>
        <Way notice={notice} />
      </div>
      {notice.figures.length > 0 && (
        <ul className={notice.figures.length > 2 ? 'latestfigs many' : 'latestfigs'}>
          {notice.figures.map((f) => (
            <li key={f.name}>
              <b>{f.value}</b>
              <span>
                <strong>{f.name}</strong>{' '}
                {f.gain
                  ? t('notices.less', { time: f.gain })
                  : f.before && t('notices.before', { value: f.before })}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Where a notice leads: its activity, or your fitness for a jump in load. */
function Way({ notice }: { notice: Notice }) {
  if (notice.activity !== null)
    return <More to={`/activities/${notice.activity}`}>{t('notices.activity')}</More>;
  if (notice.kind === 'ramp') return <More to="/progress">{t('notices.form')}</More>;
  return <More to="/estimates">{t('notices.estimates')}</More>;
}

function List({ notices }: { notices: Notice[] }) {
  const [kind, setKind] = useState<Kind | null>(null);
  const shown = kind ? notices.filter((n) => n.kind === kind) : notices;
  return (
    <section className="col noticelist" aria-label={t('home.notifications')}>
      <div className="fitranges" role="group" aria-label={t('notices.kinds')}>
        {([null, ...KINDS] as const).map((k) => (
          <button key={k ?? 'all'} type="button" aria-pressed={kind === k} onClick={() => setKind(k)}>
            {t(k ? `notices.kind.${k}` : 'notices.all')}
          </button>
        ))}
      </div>
      {shown.length === 0 && <p className="soft">{t('notices.noneOfKind')}</p>}
      <ul>
        {shown.map((n) => (
          <li key={n.id} className={n.kind}>
            <MaterialIcon name={ICONS[n.kind]} />
            <div>
              <div className="noticehead">
                <h2>
                  {n.activity === null ? n.title : <Link to={`/activities/${n.activity}`}>{n.title}</Link>}
                </h2>
                <time dateTime={n.at.toISOString()}>{shortDay(n.at)}</time>
              </div>
              {n.figures.length > 0 && (
                <ul className="noticefigs">
                  {n.figures.map((f) => (
                    <li key={f.name}>
                      <b>{f.value}</b>
                      <span>{f.before ? t('notices.was', { name: f.name, value: f.before }) : f.name}</span>
                    </li>
                  ))}
                </ul>
              )}
              {n.kind === 'ramp' && <Way notice={n} />}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
