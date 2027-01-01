import { aiStatusQuery } from '@zankup/core';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';

import { api } from '../api';
import { Chat } from '../coach/Chat';
import '../coach/coach.css';
import { Weekly } from '../coach/Weekly';
import { Ahead } from '../empty/art';
import { EmptyBand } from '../empty/EmptyBand';
import { Failed } from '../empty/Failed';
import '../home/home.css';
import { t } from '../i18n';
import { MaterialIcon } from '../MaterialIcon';
import { PageSkeleton } from '../Skeleton';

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
      ) : ready ? (
        <section className="hero">
          <div className="wrap herotext">
            <h1>{t('coach.title')}</h1>
            <p className="lead">{t('coach.intro')}</p>
          </div>
        </section>
      ) : status.isError ? (
        <Failed retry={() => void status.refetch()} busy={status.isFetching} />
      ) : info ? (
        <EmptyBand
          tall
          title={t('empty.coach.title')}
          lead={`${t('empty.coach.lead')} ${info.available ? '' : t('empty.coach.key')}`.trim()}
          art={<Ahead />}
          actions={
            <Link className="primary" to="/settings/ai">
              <MaterialIcon name="key" />
              {t('empty.coach.action')}
            </Link>
          }
        />
      ) : (
        <PageSkeleton cards={1} />
      )}
      {ready && (
        <div className="wrap todaybody">{spent ? <p className="warn">{t('coach.budget')}</p> : <Chat />}</div>
      )}
    </div>
  );
}
