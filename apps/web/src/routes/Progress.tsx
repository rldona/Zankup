/**
 * Progress (OS-1001, docs/web-redesign.md): this week across the top, with a segment per sport; then the
 * indicators as rows of one table (Fitness, Relative effort, the 5 km prediction, Training zones,
 * Skills, Monthly activities and the Training log), each opening its page under /progress; beside them,
 * from 1200 px, the goals, the year's bests and the data sources. Under that they stack.
 */
import { t } from '../i18n';
import { EffortCard, FitnessCard, PredictionsCard } from '../progress/Fitness';
import { GoalsCard, MonthlyCard, SourcesCard } from '../progress/More';
import { LogCard, VolumeCard } from '../progress/Volume';
import { BestsCard, SkillsCard, ZonesCard } from '../progress/Zones';

export function Progress() {
  return (
    <section className="page progress">
      <VolumeCard />
      <div className="pcols">
        <section className="pmain" aria-labelledby="p-indicators">
          <div>
            <h2 id="p-indicators">{t('progress.indicators')}</h2>
            <div className="hrows">
              <FitnessCard />
              <EffortCard />
              <PredictionsCard />
              <ZonesCard />
              <SkillsCard />
              <MonthlyCard />
              <LogCard />
            </div>
          </div>
        </section>
        <aside className="pside">
          <GoalsCard />
          <BestsCard />
          <SourcesCard />
        </aside>
      </div>
    </section>
  );
}
