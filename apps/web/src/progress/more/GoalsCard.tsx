/**
 * Goals on Progress (OS-1005), drawn flat for the web: up to three goals as rows in the side column,
 * each with what is done so far, its target per period and a thin bar; "See all" opens the Goals page.
 * The ring stays for the activity's Context section (detail/Context.tsx).
 */
import { goalsQuery, type GoalOut, type GoalPeriod } from '@zankup/core';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';

import { api } from '../../api';
import { t } from '../../i18n';
import { MaterialIcon } from '../../MaterialIcon';
import { Bone, Pulse } from '../../Skeleton';
import { SideSection } from '../rows';
import { sportDot } from '../volume/format';
import { goalIcon, goalSport, goalValue, useFormat } from './data';
import '../more.css';

/**
 * A goal's ring: how far along it is, filling clockwise from the top, with its sport in the middle (also
 * on the activity's Goals block).
 */
export function GoalRing({
  goal,
  size = 56,
}: {
  goal: Pick<GoalOut, 'sport' | 'current' | 'target'>;
  size?: number;
}) {
  const stroke = size * 0.09;
  const r = size / 2 - stroke / 2 - 1;
  const length = 2 * Math.PI * r;
  const done = goal.target > 0 ? Math.min(1, goal.current / goal.target) : 0;
  return (
    <span className="goalring" style={{ width: size, height: size }} aria-hidden="true">
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        <circle className="track" cx={size / 2} cy={size / 2} r={r} strokeWidth={stroke} />
        {done > 0 && (
          <circle
            className="fill"
            cx={size / 2}
            cy={size / 2}
            r={r}
            strokeWidth={stroke}
            strokeDasharray={`${done * length} ${length}`}
            transform={`rotate(-90 ${size / 2} ${size / 2})`}
          />
        )}
      </svg>
      <MaterialIcon name={goalIcon(goal.sport)} />
    </span>
  );
}

/** The side section on Progress: up to three goals, each with its figures and a thin bar. */
export function GoalsCard() {
  const format = useFormat();
  const goals = useQuery(goalsQuery(api));
  const list = goals.data ?? [];
  return (
    <SideSection id="p-goals" title={t('progress.goals')} right={<Link to="/goals">{t('home.seeAll')}</Link>}>
      {goals.isPending ? (
        <Pulse>
          <Bone height={44} />
        </Pulse>
      ) : !list.length ? (
        <p className="note">
          <Link to="/goals">{t('progress.noGoals')}</Link>
        </p>
      ) : (
        <div className="hrows">
          {list.slice(0, 3).map((g) => (
            <div key={g.id} className="hrow sidrow">
              <span>
                <i className="sdot" style={sportDot(g.sport)} aria-hidden="true" />
                {goalSport(g.sport)}
              </span>
              <b className="num">
                {goalValue(g.metric, g.current, format)} /{' '}
                {t(`progress.goalPer.${g.period as GoalPeriod}`, {
                  value: goalValue(g.metric, g.target, format),
                })}
              </b>
              <span className="thinbar" aria-hidden="true">
                <i style={{ width: `${Math.min(1, g.target > 0 ? g.current / g.target : 0) * 100}%` }} />
              </span>
            </div>
          ))}
        </div>
      )}
    </SideSection>
  );
}
