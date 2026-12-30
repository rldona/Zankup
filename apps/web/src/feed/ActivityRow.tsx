/** An activity in the list: a line that opens it, its figures in columns where there is room. */
import { formatActivityDate, type ActivitySummary } from '@zankup/core';
import { memo, type CSSProperties } from 'react';
import { Link } from 'react-router';

import { GoalReachedCapsule } from '../detail/GoalReached';
import { useActivityIntent } from '../detail/prefetch';
import { workoutTypeSuffix } from '../detail/workoutTypes';
import { locale, t } from '../i18n';
import { asSport, type Format } from '../progress/more/data';
import { SportGlyph } from '../SportIcon';
import { rowFigures, type Figure } from './figures';

function Cell({ figure, className }: { figure: Figure | null; className: string }) {
  return (
    <span className={className}>
      {figure && (
        <>
          <span className="visually-hidden">{t(figure.label)} </span>
          <span className="num">{figure.value}</span>
        </>
      )}
    </span>
  );
}

export const ActivityRow = memo(function ActivityRow({
  activity,
  start,
  search,
  format,
  load,
  heaviest,
  on,
  onShow,
}: {
  activity: ActivitySummary;
  start: string;
  search: string;
  format: Format;
  load: number | null;
  heaviest: number;
  /** Shown in the preview beside the list. */
  on: boolean;
  /** Only where there is a preview: the row under the pointer or the focus is the one it shows. */
  onShow: ((id: number) => void) | null;
}) {
  const sport = asSport(activity.sport);
  const { distance, time, rate } = rowFigures(activity, sport, format);
  // Resting on the row fetches its page (OS-1013).
  const intent = useActivityIntent()(activity.id);
  return (
    <Link
      to={{ pathname: `/activities/${activity.id}`, search }}
      className={`feedrow${on ? ' on' : ''}${distance ? '' : ' nodist'}`}
      style={{ '--sport': `var(--${sport})` } as CSSProperties}
      {...intent}
      onPointerEnter={(event) => {
        intent.onPointerEnter(event);
        onShow?.(activity.id);
      }}
      onFocus={() => {
        intent.onFocus();
        onShow?.(activity.id);
      }}
    >
      <span className="fsport" aria-hidden="true">
        <SportGlyph sport={sport} />
      </span>
      <span className="fname">
        <b>{activity.name ?? t(`sport.${sport}`)}</b>
        <small>
          {formatActivityDate(start, locale)}
          {workoutTypeSuffix(activity)}
        </small>
      </span>
      <Cell figure={distance} className="fdist" />
      <Cell figure={time} className="ftime" />
      <Cell figure={rate} className="frate" />
      <span className="feffort">
        {load != null && (
          <>
            <span className="num">{t('feed.effort', { load: Math.round(load) })}</span>
            <i>
              <i style={{ width: `${Math.min(100, (load / heaviest) * 100)}%` }} />
            </i>
          </>
        )}
      </span>
      {!!activity.goals_reached?.length && (
        <div className="fgoal">
          <GoalReachedCapsule goals={activity.goals_reached} />
        </div>
      )}
    </Link>
  );
});
