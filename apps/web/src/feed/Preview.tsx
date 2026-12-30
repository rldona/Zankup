/** Beside the list on a desktop: the activity under the pointer, with its route and its figures. */
import {
  formatActivityDate,
  localStart,
  musclesFor,
  musclesFromExercises,
  routeThumbnail,
  type ActivitySummary,
} from '@zankup/core';
import { Link } from 'react-router';

import { BodyThumb } from '../detail/BodyMap';
import { locale, t } from '../i18n';
import { asSport, type Format } from '../progress/more/data';
import { SportGlyph } from '../SportIcon';
import { rowFigures } from './figures';

export function Preview({
  activity: a,
  search,
  format,
  load,
}: {
  activity: ActivitySummary;
  search: string;
  format: Format;
  load: number | null;
}) {
  const sport = asSport(a.sport);
  const { distance, time, rate, hr } = rowFigures(a, sport, format);
  const route = routeThumbnail(a.route, 380, 274, 22);
  const muscles = musclesFor(musclesFromExercises(a.exercises), a.workout_type);
  const figures = [
    distance,
    time,
    rate,
    hr,
    load != null ? { label: 'feed.stat.effort' as const, value: String(Math.round(load)) } : null,
    a.ascent_m ? { label: 'feed.stat.ascent' as const, value: format.elevation(a.ascent_m) } : null,
  ].filter((f) => f !== null);
  return (
    <aside className="feedpreview" aria-label={t('feed.preview')}>
      <div className="fpicture">
        {a.photo ? (
          <img src={`/api/photos/${a.photo}?thumb=true`} alt="" />
        ) : route ? (
          <svg className="froute" viewBox="0 0 380 274" role="img" aria-label={t('today.route')}>
            <polyline points={route} />
          </svg>
        ) : muscles.size > 0 ? (
          <BodyThumb worked={muscles} />
        ) : (
          <SportGlyph sport={sport} />
        )}
      </div>
      <div>
        <h2>{a.name ?? t(`sport.${sport}`)}</h2>
        <p>{formatActivityDate(localStart(a.start_utc, a.timezone), locale)}</p>
      </div>
      <dl>
        {figures.map((f) => (
          <div key={f.label}>
            <dt>{t(f.label)}</dt>
            <dd className="num">{f.value}</dd>
          </div>
        ))}
      </dl>
      <Link to={{ pathname: `/activities/${a.id}`, search }} className="fopen">
        {t('today.openActivity')}
      </Link>
    </aside>
  );
}
