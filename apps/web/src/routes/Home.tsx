import { aiStatusQuery } from '@zankup/core';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';

import { api } from '../api';
import { FirstSteps } from '../home/FirstSteps';
import { LastDay, LastSevenDays, Metrics, UsualWeek } from '../home/Widgets';
import { t } from '../i18n';
import { MaterialIcon } from '../MaterialIcon';
import { Sample } from '../sample/Sample';
import { useWelcomeState } from '../sample/useWelcomeState';
import { WeekHeader } from '../week/WeekHeader';
import { Wordmark } from '../Wordmark';

/**
 * Home (OS-903, OS-904), as the app's: this week, the last day with activities, the metrics and the last
 * seven days, in that order (the last seven days at the end) at every size (docs/prototypes/web). On a phone the header is the wordmark
 * with the Coach and the notifications; from 600 px those two are in the rail.
 */
export function Home() {
  const ai = useQuery({ ...aiStatusQuery(api), retry: false });
  const state = useWelcomeState();
  return (
    <section className="page home">
      {/* On a phone, as the app: the wordmark on the left, then the Coach and the notifications. From
          600 px the wordmark is centred and those two live in the rail. */}
      <div className="titlebar">
        <span className="homemark" aria-hidden="true">
          <Wordmark height="1.1rem" />
        </span>
        <h1>{t('nav.home')}</h1>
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
      {/* One column at every size: the week across the full width, then the last day, the metrics in
          one row where there is room, and the last seven days in one card at the end. */}
      <FirstSteps state={state} />
      {state?.activities === false ? (
        // Nothing to show yet: samples, and what a health source already gives (OS-809).
        <div className="samplegrid">
          <Sample section="week" state={state} />
          <Sample section="activities" state={state} />
          <Sample section="estimates" state={state} />
          {state.health ? <LastSevenDays /> : <Sample section="sleep" state={state} />}
        </div>
      ) : (
        <div className="homegrid">
          <div className="h-week">
            <WeekHeader footer={<UsualWeek />} />
          </div>
          <div className="h-day">
            <LastDay />
          </div>
          <div className="h-metrics">
            <Metrics />
          </div>
          <div className="h-last">
            <LastSevenDays />
          </div>
        </div>
      )}
    </section>
  );
}
