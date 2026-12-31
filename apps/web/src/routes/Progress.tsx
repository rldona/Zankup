/**
 * Fitness (OS-1001): how fit the person is, in a sentence and a chart; then how much they train, what
 * they could run, whether they will meet their goals and how hard they go; their thresholds, and the
 * rest of what their training says. Each part leads to its page under /progress.
 */
import { t } from '../i18n';
import { FitnessBand } from '../form/FitnessBand';
import { HowHard, HowMuch, Thresholds, WhatToday } from '../form/Questions';
import { GoalsColumn } from '../home/Columns';
import '../home/home.css';
import '../form/form.css';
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
        <section className="hero">
          <div className="wrap herotext">
            <h1>{t('nav.form')}</h1>
            <p className="lead">{t('form.lead')}</p>
          </div>
        </section>
        <div className="wrap todaybody">
          <div className="samplegrid">
            <Sample section="volume" state={state} />
            <Sample section="fitness" state={state} />
            <Sample section="estimates" state={state} />
            {goals}
          </div>
        </div>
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
