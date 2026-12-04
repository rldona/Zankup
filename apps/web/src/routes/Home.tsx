import { aiStatusQuery } from '@zankup/core';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';

import { api } from '../api';
import { CoachLine, Form, LastActivity, LastSevenDays, TodayHealth } from '../home/Widgets';
import { locale, t } from '../i18n';
import { MaterialIcon } from '../MaterialIcon';
import { WeekHeader } from '../week/WeekHeader';
import { Wordmark } from '../Wordmark';

/**
 * Home (OS-903, OS-904, docs/web-redesign.md). From 1200 px two columns: this week, the form and the
 * last activity in the main one; today, the Coach's line and the last seven days beside it. Under that
 * they stack in the same order. With the rail the title shows as on every screen, today's date on its
 * right; on a phone the header is the wordmark with the Coach and the notifications.
 */
export function Home() {
  const ai = useQuery({ ...aiStatusQuery(api), retry: false });
  const today = new Date().toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long' });
  return (
    <section className="page home">
      <div className="titlebar">
        <span className="homemark phone-only" aria-hidden="true">
          <Wordmark height="1.1rem" />
        </span>
        <h1>{t('nav.home')}</h1>
        <span className="note rail-only hdate">{today.charAt(0).toUpperCase() + today.slice(1)}</span>
        {ai.data?.available && ai.data.enabled && (
          <Link to="/coach" className="iconbtn phone-only" aria-label={t('nav.coach')} title={t('nav.coach')}>
            <MaterialIcon name="wand_stars" />
          </Link>
        )}
        <Link
          to="/notifications"
          className="iconbtn phone-only"
          aria-label={t('home.notifications')}
          title={t('home.notifications')}
        >
          <MaterialIcon name="notifications" />
        </Link>
      </div>
      <div className="homegrid">
        <div className="hmain">
          <WeekHeader />
          <Form />
          <LastActivity />
        </div>
        <div className="hside">
          <TodayHealth />
          <CoachLine />
          <LastSevenDays />
        </div>
      </div>
    </section>
  );
}
