import { aiStatusQuery } from '@zankup/core';
import { useQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { Link } from 'react-router';

import { api } from '../api';
import { Chat } from '../coach/Chat';
import '../coach/coach.css';
import { Weekly } from '../coach/Weekly';
import '../home/home.css';
import { t } from '../i18n';

/**
 * The Coach (OS-705, OS-915): the weekly report on top (OS-704), any of the last weeks, and under it
 * questions in natural language, answered as they are written. Nothing is stored.
 */
export function Coach() {
  const status = useQuery({ ...aiStatusQuery(api), retry: false });
  const info = status.data;
  const ready = info?.available && info.enabled;
  const spent = !!info?.budget?.exceeded;
  return (
    <div className="todaypage coachpage">
      {ready && info.weekly ? (
        <Weekly canWrite={!spent} />
      ) : (
        <Plain>
          {ready && <p className="lead">{t('coach.intro')}</p>}
          {status.isError && <p className="lead">{t('common.error')}</p>}
          {info && !ready && (
            <>
              <p className="lead">{t(info.available ? 'coach.isOff' : 'coach.noKey')}</p>
              <p>
                <Link to="/settings/ai">{t('coach.openSettings')}</Link>
              </p>
            </>
          )}
        </Plain>
      )}
      {ready && (
        <div className="wrap todaybody">{spent ? <p className="warn">{t('coach.budget')}</p> : <Chat />}</div>
      )}
    </div>
  );
}

/** The band without a report: only the name and a line. */
const Plain = ({ children }: { children: ReactNode }) => (
  <section className="hero">
    <div className="wrap herotext">
      <h1>{t('coach.title')}</h1>
      {children}
    </div>
  </section>
);
