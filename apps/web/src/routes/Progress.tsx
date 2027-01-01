/**
 * Fitness (OS-1001): how fit the person is, in a sentence and a chart; then how much they train, what
 * they could run, whether they will meet their goals and how hard they go; their thresholds, and the
 * rest of what their training says. Each part leads to its page under /progress.
 */
import { Link } from 'react-router';

import { Curve } from '../empty/art';
import { bringFrom } from '../empty/bring';
import { EmptyBand } from '../empty/EmptyBand';
import { t } from '../i18n';
import { FitnessBand } from '../form/FitnessBand';
import { HowHard, HowMuch, Thresholds, WhatToday } from '../form/Questions';
import { GoalsColumn } from '../home/Columns';
import '../home/home.css';
import '../form/form.css';
import { MaterialIcon } from '../MaterialIcon';
import { EffortCard } from '../progress/Fitness';
import { useToday } from '../progress/fitness/data';
import { MonthlyCard, SourcesCard } from '../progress/More';
import { useFormat } from '../progress/more/data';
import { LogCard, SeriesCard } from '../progress/Volume';
import { BestsCard, SkillsCard } from '../progress/Zones';
import { Sample } from '../sample/Sample';
import { useWelcomeState } from '../sample/useWelcomeState';

export function Progress() {
  const state = useWelcomeState();
  const today = useToday();
  const format = useFormat();
  const goals =
    state?.goal === false ? (
      <Sample section="goal" state={state} />
    ) : (
      <GoalsColumn today={today} format={format} title={t('form.goals')} />
    );
  if (state?.activities === false)
    return (
      <div className="todaypage formpage">
        <EmptyBand
          tall={!state.goal}
          title={t('empty.form.title')}
          lead={t('empty.form.lead')}
          art={<Curve />}
          actions={
            <Link className="primary" to={bringFrom(state)}>
              <MaterialIcon name="upload" />
              {t('empty.bring')}
            </Link>
          }
        />
        {state.goal && <div className="wrap todaybody">{goals}</div>}
      </div>
    );
  return (
    <div className="todaypage formpage">
      <FitnessBand />
      <div className="wrap todaybody">
        <div className="questions">
          <HowMuch />
          <WhatToday />
          {goals}
          <HowHard />
        </div>
        <Thresholds />
        <section className="formpart">
          <h2>{t('form.rest')}</h2>
          <div className="formrest">
            <EffortCard />
            <MonthlyCard />
            <LogCard />
            <SeriesCard />
            <SkillsCard />
            <BestsCard />
            <SourcesCard />
          </div>
        </section>
      </div>
    </div>
  );
}
