/**
 * What a new account still has to do (OS-810), at the top of Home: each step ticks itself off as it
 * happens, and the card goes once everything required is done.
 */
import {
  firstSteps,
  queryKeys,
  welcomeQuery,
  type FirstStep,
  type FirstStepPlace,
  type MaterialIcon as MaterialIconName,
} from '@zankup/core';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import { Link } from 'react-router';

import { api } from '../api';
import { t } from '../i18n';
import { MaterialIcon } from '../MaterialIcon';
import { CardTitle } from '../ui';

const PLACES: Record<FirstStepPlace, string> = {
  profile: '/profile',
  heart: '/settings/heart',
  activities: '/welcome?step=activities',
  health: '/settings/health',
  goals: '/goals',
};

const ICONS: Record<FirstStep['key'], MaterialIconName> = {
  you: 'person',
  activity: 'directions_run',
  health: 'favorite',
  goal: 'flag',
};

export function FirstSteps() {
  const queryClient = useQueryClient();
  const { data } = useQuery({
    ...welcomeQuery(api),
    retry: false,
    staleTime: 0, // what was just done elsewhere shows ticked on coming back
    // While something is on its way, so that it ticks off by itself.
    refetchInterval: ({ state: { data: s } }) =>
      !s || s.activities ? false : s.importing ? 5_000 : s.garmin ? 30_000 : false,
  });

  // The first activity arrived with Home open: the rest of Home is fetched again with it.
  const had = useRef(data?.activities);
  useEffect(() => {
    if (had.current === false && data?.activities)
      void queryClient.invalidateQueries({ predicate: (q) => q.queryKey[0] !== queryKeys.welcome[0] });
    had.current = data?.activities;
  }, [data?.activities, queryClient]);

  const steps = data && firstSteps(data);
  if (!steps) return null;
  return (
    <section className="panel firststeps" aria-labelledby="first-steps">
      <CardTitle
        id="first-steps"
        right={
          <span className="note">
            {t('first.count', { done: steps.filter((s) => s.done).length, total: steps.length })}
          </span>
        }
      >
        {t('first.title')}
      </CardTitle>
      <ul>
        {steps.map((step) => (
          <li key={step.key}>
            <Step step={step} />
          </li>
        ))}
      </ul>
      <p className="note">{t('first.help')}</p>
    </section>
  );
}

function Step({ step }: { step: FirstStep }) {
  if (step.done)
    return (
      <div className="done">
        <MaterialIcon name="check" />
        <span>
          <b>{t(`first.${step.key}`)}</b>
        </span>
        <small>{t('first.done')}</small>
      </div>
    );
  return (
    <Link to={PLACES[step.place]}>
      <MaterialIcon name={ICONS[step.key]} />
      <span>
        <b>{t(`first.${step.key}`)}</b>
        <small>{t(step.coming ? 'first.coming' : `first.${step.key}.note`)}</small>
      </span>
      {step.optional && <small>{t('first.optional')}</small>}
      <i aria-hidden="true">›</i>
    </Link>
  );
}
