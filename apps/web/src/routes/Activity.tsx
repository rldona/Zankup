import {
  activityCharts,
  activityFigures,
  ApiError,
  activityQuery,
  elevationProfile,
  formatActivityDate,
  formatDuration,
  formatters,
  localStart,
  musclesFor,
  musclesWorked,
  sectionStats,
  splitSpeeds,
  SPORTS,
  streamsQuery,
  usesPace,
  type ActivityChart,
  type ActivityDetail,
  type ChartKey,
  type MessageKey,
  type Series,
  type Sport,
  effortShown,
} from '@zankup/core';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { useParams } from 'react-router';

import { api } from '../api';
import { ChartCard } from '../detail/ChartCard';
import { cursorStore } from '../detail/cursorStore';
import { Explorer } from '../detail/Explorer';
import {
  EffortBlock,
  ExercisesBlock,
  FitnessBlock,
  GoalsBlock,
  MatchesBlock,
  PaceZonesBlock,
  ResultsBlock,
} from '../detail/Context';
import { hasMatches, powerFigures, useActivityContext } from '../detail/activityContext';
import { GoalReachedBanner } from '../detail/GoalReached';
import { HrZones, PowerCurve, PowerZones, RouteAndSegments } from '../detail/Sections';
import { SplitsTable, TrainingAnalysis } from '../detail/Splits';
import { ActivityActions, Meta, Photos } from '../detail/Tools';
import { MuscleCover } from '../detail/BodyMap';
import { Strength } from '../detail/Strength';
import { Summary } from '../detail/Summary';
import { Tabs, type Tab } from '../detail/Tabs';
import { workoutTypeSuffix } from '../detail/workoutTypes';
import { locale, t } from '../i18n';
import { usePrefs } from '../prefs';
import { useResolvedTheme } from '../theme';
import { ActivitySkeleton } from '../Skeleton';
import { CardTitle } from '../ui';
import { MaterialIcon } from '../MaterialIcon';
import { PHONE, useMedia } from '../media';
import '../detail/activity.css';
import '../detail/page.css';

type Format = ReturnType<typeof formatters>;

const asSport = (value: string): Sport =>
  (SPORTS as readonly string[]).includes(value) ? (value as Sport) : 'other';

/**
 * Activity detail (OS-205 to OS-208, OS-216, OS-1006 to OS-1008): a deep band with the name, the figures
 * and the route beside its profile, then one tab for each part the activity has (the summary, the pace,
 * the heart, the laps, how it compares…) and the original file.
 */
export function Activity() {
  const id = Number(useParams().id);
  const valid = Number.isInteger(id) && id > 0;
  const activity = useQuery({ ...activityQuery(api, id), enabled: valid });
  // How it compares loads beside the activity, not after it (Detail reads it from the cache).
  useActivityContext(id, valid);

  if (!valid || (activity.error instanceof ApiError && activity.error.status === 404)) {
    return (
      <section className="page">
        <p className="state">{t('activity.notFound')}</p>
      </section>
    );
  }
  if (activity.data) return <Detail activity={activity.data} />; // kept offline, even if a refetch failed
  if (activity.isError) {
    return (
      <section className="page">
        <p className="state" role="alert">
          {t('common.error')}
        </p>
      </section>
    );
  }
  return (
    <section className="page">
      <ActivitySkeleton />
    </section>
  );
}

/** The charts drawn over the elevation, as Strava's. */
const OVER_ELEVATION = new Set(['power', 'hr', 'speed', 'pace', 'gap', 'cad']);

function Detail({ activity }: { activity: ActivityDetail }) {
  const prefs = usePrefs();
  const format = useMemo(() => formatters(prefs), [prefs]);
  const theme = useResolvedTheme();
  const sport = asSport(activity.sport);
  const pace = usesPace(sport);
  const streams = useQuery({ ...streamsQuery(api, activity.id), enabled: activity.streams != null });
  const series = streams.data as Series | undefined;
  const context = useActivityContext(activity.id);
  // The cursor and the section, shared by the map, the profile and every chart. The cursor is a store,
  // not state: moving over a chart moves the map's dot without redrawing the page (OS-1013).
  const [cursor] = useState(cursorStore);
  const [section, setSection] = useState<[number, number] | null>(null);
  const charts = useMemo(
    () =>
      series ? activityCharts(series, { sport, pace, units: prefs.units, format, activity, t, locale }) : [],
    [series, sport, pace, prefs.units, format, activity],
  );
  // The altitude behind the training analysis' bars.
  const elevation = useMemo(
    () => elevationProfile(series?.dist, series?.alt, activity.distance_m ?? 0),
    [series, activity.distance_m],
  );
  const phone = useMedia(PHONE);
  // A strength workout without a route has its body map for a cover, as a route has its map.
  // The watch's exercises, else the workout type chosen for it (OS-1015).
  const muscles = useMemo(
    () => musclesFor(musclesWorked(activity.sets ?? []), activity.workout_type),
    [activity.sets, activity.workout_type],
  );
  const cover = muscles.size > 0 && !activity.has_gps && <MuscleCover worked={muscles} />;

  const loading = activity.streams != null && streams.isPending;
  const fastestSplit = Math.max(0, ...splitSpeeds(activity.splits));
  const extraFigures = (chart: ActivityChart): [string, string][] => {
    if (sport === 'run' && (chart.key === 'pace' || chart.key === 'speed'))
      return [
        [t('detail.moving'), formatDuration(activity.moving_s ?? activity.duration_s)],
        [t('detail.elapsed'), formatDuration(activity.duration_s)],
        ...(fastestSplit
          ? ([[t('detail.fastestSplit'), format.speedFor(fastestSplit, true)]] as [string, string][])
          : []),
      ];
    // A ride's power chart also gets its work, intensity and training load (the server's).
    return chart.key === 'power' ? powerFigures(context) : [];
  };
  const altitude = charts.find((c) => c.key === 'alt')?.values;
  const chartCard = (key: string) => {
    const chart = charts.find((c) => c.key === key || (key === 'speed' && c.key === 'pace'));
    if (!chart || !series) return null;
    const extra = extraFigures(chart);
    return (
      <ChartCard
        key={chart.key}
        chart={extra.length ? { ...chart, footer: [...chart.footer, ...extra] } : chart}
        series={series}
        units={prefs.units}
        theme={theme}
        section={section}
        onHover={cursor.set}
        backdrop={OVER_ELEVATION.has(chart.key) ? altitude : undefined}
      />
    );
  };

  // What the activity has, so that no tab opens on nothing.
  const recorded = new Set(charts.map((c) => c.key));
  const m = activity.metrics;
  const parts: (Tab | false)[] = [
    {
      key: 'summary',
      label: t('activity.tab.summary'),
      left: (
        <>
          <Summary activityId={activity.id} name={activity.name} />
          {activity.description && (
            <section className="panel">
              <p className="desc">{activity.description}</p>
            </section>
          )}
          {sport === 'strength' && <ExercisesBlock activity={activity} />}
          <Photos activityId={activity.id} photos={activity.photo_list ?? []} />
        </>
      ),
      right: context && (
        <>
          <EffortBlock context={context} />
          <GoalsBlock context={context} />
          <FitnessBlock context={context} />
        </>
      ),
    },
    (activity.sets ?? []).length > 0 && {
      key: 'sets',
      label: t('strength.sets'),
      left: <Strength sets={activity.sets} cover={!!cover} />,
    },
    (recorded.has('power') || !!m?.power_zones?.length || !!m?.power_curve.length) && {
      key: 'power',
      label: t('metric.power'),
      left: (
        <>
          {chartCard('power')}
          <PowerZones activity={activity} />
        </>
      ),
      right: <PowerCurve activity={activity} />,
    },
    // A ride has no splits, as Strava's: its laps say it.
    (['speed', 'pace', 'cad', 'alt'].some((key) => recorded.has(key as ChartKey)) ||
      (sport !== 'ride' && activity.splits.length > 1)) && {
      key: 'pace',
      label: t(pace ? 'metric.pace' : 'metric.speed'),
      left: (
        <>
          {sport === 'run' && (
            <TrainingAnalysis
              activityId={activity.id}
              splits={activity.splits}
              pace={pace}
              elevation={elevation}
            />
          )}
          {sport !== 'ride' && <SplitsTable activity={activity} format={format} pace={pace} />}
          {context && <PaceZonesBlock context={context} series={series ?? null} />}
        </>
      ),
      right: (
        <>
          {chartCard('speed')}
          {chartCard('gap')}
          {chartCard('cad')}
          {chartCard('alt')}
        </>
      ),
    },
    recorded.has('hr') && {
      key: 'heart',
      label: t('metric.hr'),
      left: chartCard('hr'),
      right: series && (
        <HrZones series={series} activity={activity} hrMax={prefs.hrMax} estimated={prefs.hrMaxEstimated} />
      ),
    },
    activity.laps.length > 1 && {
      key: 'laps',
      label: t('activity.laps'),
      left: <Laps activity={activity} format={format} pace={pace} />,
    },
    (hasMatches(context) ||
      !!activity.route_group ||
      !!activity.segments?.length ||
      activity.best_efforts.length > 0 ||
      !!context?.medals.length ||
      !!context?.segments.length) && {
      key: 'compare',
      label: t('activity.tab.compare'),
      left: (
        <>
          {context && <MatchesBlock context={context} activityId={activity.id} pace={pace} />}
          <RouteAndSegments activity={activity} />
        </>
      ),
      right: (
        <>
          <BestEfforts activity={activity} format={format} />
          {context && <ResultsBlock context={context} ride={sport === 'ride'} />}
        </>
      ),
    },
  ];

  return (
    <article className="activitypage">
      <div className="aband">
        {/* On a phone, as the app's pushed screen: back, edit, share and photos over the page. */}
        {phone && <ActivityActions activity={activity} floating />}
        <div className="awrap">
          <header className="ahead">
            <div>
              <h1>{activity.name ?? t(`sport.${sport}`)}</h1>
              <p className="csub">
                {t(`sport.${sport}`)} ·{' '}
                {formatActivityDate(localStart(activity.start_utc, activity.timezone), locale)}
                {workoutTypeSuffix(activity)}
                {activity.device ? ` · ${activity.device}` : ''}
              </p>
              <Meta activity={activity} />
            </div>
            {!phone && <ActivityActions activity={activity} />}
          </header>
          <Figures {...activityFigures(activity, { pace, format, t, locale })} />
          {series ? (
            <Explorer
              series={series}
              charts={charts}
              sport={sport}
              format={format}
              cursor={cursor}
              section={section}
              onSection={setSection}
              cover={cover}
            >
              {section && (
                <SectionFigures
                  series={series}
                  section={section}
                  format={format}
                  pace={pace}
                  onClear={() => setSection(null)}
                  activityId={activity.id}
                />
              )}
            </Explorer>
          ) : loading ? (
            <div className="aexplore" aria-busy="true">
              <span className="visually-hidden" role="status">
                {t('common.loading')}
              </span>
              {cover || <i className="await" />}
              <i className="await" />
            </div>
          ) : (
            cover && <div className="aexplore">{cover}</div>
          )}
        </div>
      </div>

      <div className="awrap abody">
        <GoalReachedBanner goals={context?.goals_reached} />
        <Tabs tabs={parts.filter((part) => part !== false)} label={t('activity.tabs')} />
        <p className="note origin">
          {t('activity.origin')}: {sourceLabel(activity.source)}
          {activity.has_fit && (
            <>
              {' · '}
              <a href={`/api/activities/${activity.id}/fit`} download>
                {t('activity.download')}
                {activity.original_format && activity.original_format !== 'fit'
                  ? ` (${activity.original_format.toUpperCase()})`
                  : ''}
              </a>
            </>
          )}
        </p>
      </div>
    </article>
  );
}

function sourceLabel(source: string): string {
  const key = `activity.source.${source}`;
  return key === 'activity.source.garmin' ||
    key === 'activity.source.strava' ||
    key === 'activity.source.manual'
    ? t(key)
    : source;
}

/** The figures under the title (OS-908), as the app's: the six that matter in columns, the rest behind "More". */
function Figures({ main, more }: { main: [string, string][]; more: [string, string][] }) {
  const [open, setOpen] = useState(false);
  const list = (items: [string, string][]) => (
    <dl className="figs num">
      {items.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
  return (
    <section className="figures" aria-label={t('activity.figures')}>
      {list(main)}
      {more.length > 0 && open && list(more)}
      {more.length > 0 && (
        <button type="button" className="link figmore" aria-expanded={open} onClick={() => setOpen(!open)}>
          {t(open ? 'activity.fig.less' : 'activity.fig.more')}
          <MaterialIcon name={open ? 'keyboard_arrow_up' : 'keyboard_arrow_down'} />
        </button>
      )}
    </section>
  );
}

/** The selected section's figures, with "save as segment" when it has a track (OS-216, OS-308). */
function SectionFigures({
  series,
  section,
  format,
  pace,
  onClear,
  activityId,
}: {
  series: Series;
  section: [number, number];
  format: Format;
  pace: boolean;
  onClear: () => void;
  activityId: number;
}) {
  const s = sectionStats(series, section[0], section[1]);
  const figures: [string, string][] = [
    ...(s.distance_m != null
      ? ([[t('feed.stat.distance'), format.distance(s.distance_m)]] as [string, string][])
      : []),
    [t('feed.stat.time'), formatDuration(s.time_s)],
    ...(s.speed != null
      ? ([[t(pace ? 'feed.stat.pace' : 'feed.stat.speed'), format.speedFor(s.speed, pace)]] as [
          string,
          string,
        ][])
      : []),
    ...(s.ascent_m != null
      ? ([[t('feed.stat.ascent'), format.elevation(s.ascent_m)]] as [string, string][])
      : []),
    ...(s.avg_hr != null ? ([[t('feed.stat.hr'), `${s.avg_hr} bpm`]] as [string, string][]) : []),
    ...(s.avg_power != null ? ([[t('activity.power'), `${s.avg_power} W`]] as [string, string][]) : []),
  ];
  return (
    <section className="panel sectionfigs" aria-live="polite">
      <CardTitle
        right={
          <button type="button" className="link" onClick={onClear}>
            {t('activity.clearSection')}
          </button>
        }
      >
        {t('activity.section')}
      </CardTitle>
      <dl className="chartfoot num">
        {figures.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      {series.lat?.some((v) => v != null) && <SaveSegment activityId={activityId} section={section} />}
    </section>
  );
}

const EFFORT_KEYS = new Set([
  '400m',
  'half_mile',
  '1k',
  '1mile',
  '2mile',
  '5k',
  '10k',
  '15k',
  '10mile',
  'half_marathon',
  'marathon',
]);

function BestEfforts({ activity, format }: { activity: ActivityDetail; format: Format }) {
  if (!activity.best_efforts.length) return null;
  return (
    <section className="panel">
      <CardTitle>{t('activity.best')}</CardTitle>
      <table className="num">
        <thead>
          <tr>
            <th scope="col">{t('feed.stat.distance')}</th>
            <th scope="col">{t('feed.stat.time')}</th>
            <th scope="col">{t('feed.stat.pace')}</th>
          </tr>
        </thead>
        <tbody>
          {activity.best_efforts
            .filter((e) => effortShown(e.distance_key, format.unit))
            .map((e) => (
              <tr key={e.distance_key}>
                <td>
                  {EFFORT_KEYS.has(e.distance_key)
                    ? t(`effort.${e.distance_key}` as MessageKey)
                    : format.distance(e.distance_m)}
                </td>
                <td>{formatDuration(e.time_s)}</td>
                <td>{format.pace(e.distance_m / e.time_s)}</td>
              </tr>
            ))}
        </tbody>
      </table>
    </section>
  );
}

function Laps({ activity, format, pace }: { activity: ActivityDetail; format: Format; pace: boolean }) {
  if (activity.laps.length < 2) return null;
  const power = activity.laps.some((l) => l.avg_power);
  return (
    <section className="panel">
      <CardTitle>{t('activity.laps')}</CardTitle>
      <div className="scroll" tabIndex={0} role="region" aria-label={t('activity.laps')}>
        <table className="num">
          <thead>
            <tr>
              <th scope="col">#</th>
              <th scope="col">{t('feed.stat.distance')}</th>
              <th scope="col">{t('feed.stat.time')}</th>
              <th scope="col">{t(pace ? 'feed.stat.pace' : 'feed.stat.speed')}</th>
              <th scope="col">{t('activity.elev')}</th>
              <th scope="col">{t('feed.stat.hr')}</th>
              {power && <th scope="col">{t('activity.power')}</th>}
            </tr>
          </thead>
          <tbody>
            {activity.laps.map((l) => (
              <tr key={l.idx}>
                <td>{l.idx + 1}</td>
                <td>{l.distance_m ? format.distance(l.distance_m) : '—'}</td>
                <td>{formatDuration(l.duration_s)}</td>
                <td>
                  {l.distance_m && l.duration_s ? format.speedFor(l.distance_m / l.duration_s, pace) : '—'}
                </td>
                <td>
                  {l.ascent_m != null
                    ? `+${format.elevation(l.ascent_m)} / −${format.elevation(l.descent_m ?? 0)}`
                    : '—'}
                </td>
                <td>{l.avg_hr ?? '—'}</td>
                {power && <td>{l.avg_power ? `${l.avg_power} W` : '—'}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

/** Save the selected section as a personal segment (OS-325). */
function SaveSegment({ activityId, section }: { activityId: number; section: [number, number] }) {
  const [name, setName] = useState('');
  const [open, setOpen] = useState(false);
  const queryClient = useQueryClient();
  const save = useMutation({
    mutationFn: async () => {
      const { data, error } = await api.POST('/api/segments', {
        body: { activity_id: activityId, start_index: section[0], end_index: section[1], name: name.trim() },
      });
      if (!data)
        throw new Error(String((error as { detail?: unknown } | undefined)?.detail ?? t('common.error')));
      return data;
    },
    onSuccess: () => {
      setOpen(false);
      setName('');
      void queryClient.invalidateQueries({ queryKey: ['activities', 'segments'] });
    },
  });
  if (!open)
    return (
      <>
        <button type="button" className="link" onClick={() => setOpen(true)}>
          {t('segments.save')}
        </button>
        {save.isSuccess && <span className="note">{t('segments.saved')}</span>}
      </>
    );
  return (
    <form
      className="savesegment"
      onSubmit={(e) => {
        e.preventDefault();
        if (name.trim()) save.mutate();
      }}
    >
      <input
        aria-label={t('segments.name')}
        placeholder={t('segments.name')}
        value={name}
        onChange={(e) => setName(e.target.value)}
        maxLength={120}
        autoFocus
      />
      <button type="submit" className="primary" disabled={save.isPending}>
        {t('settings.save')}
      </button>
      {save.isError && <span className="note">{save.error.message}</span>}
    </form>
  );
}
