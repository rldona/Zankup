/**
 * What a new account still has to do (OS-810), on Today: each step ticks itself off as it happens, and
 * the list goes once everything required is done.
 */
import { firstSteps, type FirstStep, type FirstStepPlace, type Welcome } from '@zankup/core';
import { Link } from 'react-router';

import '../empty/empty.css';
import { t } from '../i18n';
import { MaterialIcon } from '../MaterialIcon';

const PLACES: Record<FirstStepPlace, string> = {
  profile: '/profile',
  heart: '/settings/heart',
  activities: '/welcome?step=activities',
  health: '/settings/health',
  goals: '/goals',
};

export function FirstSteps({ state }: { state: Welcome | undefined }) {
  const steps = state && firstSteps(state);
  if (!steps) return null;
  return (
    <section className="todo firststeps" aria-labelledby="first-steps">
      <h2>
        <span id="first-steps">{t(state.importing ? 'first.meanwhile' : 'first.title')}</span>
        <small>{t('first.count', { done: steps.filter((s) => s.done).length, total: steps.length })}</small>
      </h2>
      <ul>
        {steps.map((step) => (
          <li key={step.key}>
            <Step step={step} />
          </li>
        ))}
      </ul>
    </section>
  );
}

function Step({ step }: { step: FirstStep }) {
  const words = (
    <span>
      <b>{t(`first.${step.key}`)}</b>
      <small>
        {t(step.key === 'activity' && step.coming ? 'first.activity.coming' : `first.${step.key}.note`)}
        {step.optional && !step.done && ` ${t('first.optional')}.`}
      </small>
    </span>
  );
  if (step.done)
    return (
      <div className="done">
        <span className="mark">
          <MaterialIcon name="check" />
        </span>
        {words}
        <small>{t('first.done')}</small>
      </div>
    );
  return (
    <Link to={PLACES[step.place]}>
      <span className="mark" aria-hidden="true">
        {step.coming && <MaterialIcon name="sync" />}
      </span>
      {words}
      {step.coming ? <small>{t('first.coming')}</small> : <i className="go">{t(`first.${step.key}.go`)}</i>}
    </Link>
  );
}
