/**
 * What a new account still has to do (OS-810), at the top of Home: each step ticks itself off as it
 * happens, and the card goes once everything required is done.
 */
import {
  firstSteps,
  type FirstStep,
  type FirstStepPlace,
  type MaterialIcon as MaterialIconName,
  type Welcome,
} from '@zankup/core';
import { Link } from 'react-router';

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

export function FirstSteps({ state }: { state: Welcome | undefined }) {
  const steps = state && firstSteps(state);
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
