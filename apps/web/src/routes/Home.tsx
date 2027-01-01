import { activitiesQuery, daysBefore, healthDaysQuery, weekQuery } from '@zankup/core';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';

import { api } from '../api';
import { Band } from '../home/Band';
import { GoalsColumn, LastActivity, LastNight } from '../home/Columns';
import { FirstSteps } from '../home/FirstSteps';
import { Fresh } from '../home/Fresh';
import { Hero } from '../home/Hero';
import '../home/home.css';
import { useFormat } from '../progress/more/data';
import { useWelcomeState } from '../sample/useWelcomeState';
import { localToday } from '../week/today';

/**
 * Today (Home, OS-903, OS-904): the day in one sentence with the readiness and the week, then the last
 * activity, last night and the goals side by side, and at the foot the Coach and what is worth a look.
 * An account without activities has how to bring them and its first steps instead (OS-809, OS-810).
 */
export function Home() {
  const [today] = useState(localToday);
  const format = useFormat();
  const state = useWelcomeState();
  const feed = useInfiniteQuery(activitiesQuery(api));
  const items = useMemo(() => feed.data?.pages.flatMap((p) => p.items) ?? [], [feed.data]);
  const week = useQuery(weekQuery(api, today));
  // The last thirty days, as Health opens; `end` is exclusive: tomorrow, so today comes too.
  const health = useQuery(healthDaysQuery(api, daysBefore(today, 29), daysBefore(today, -1)));
  const days = health.data ?? [];
  const fresh = state?.activities === false;
  const ready = days.some((d) => d.day === today && d.readiness);

  return (
    <div className="todaypage">
      {fresh && !ready ? (
        <Fresh state={state} />
      ) : (
        <Hero
          today={today}
          days={days}
          week={week.data}
          items={items}
          format={format}
          loading={week.isPending || health.isPending}
          fresh={fresh}
        />
      )}
      <div className="wrap todaybody">
        <FirstSteps state={state} />
        {/* Before the first activity, only what a health source already gives (OS-809). */}
        {(!fresh || state.health) && (
          <div className="cols">
            {!fresh && <LastActivity items={items} today={today} format={format} />}
            <LastNight days={days} today={today} />
            {!fresh && <GoalsColumn today={today} format={format} />}
          </div>
        )}
      </div>
      {!fresh && <Band format={format} state={state} />}
    </div>
  );
}
