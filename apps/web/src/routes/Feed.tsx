import {
  activitiesQuery,
  formatActivityDate,
  formatDuration,
  formatHoursMinutes,
  formatMonth,
  formatters,
  localStart,
  monthsQuery,
  routeThumbnail,
  SPORTS,
  usesPace,
  type ActivitySummary,
  type MessageKey,
  type MonthTotals,
  type Sport,
} from '@zankup/core';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import {
  Fragment,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  type CSSProperties,
  type RefObject,
} from 'react';
import { Link, NavLink, Outlet, useMatch, useNavigate, useSearchParams } from 'react-router';

import { api } from '../api';
import { locale, t } from '../i18n';
import { usePrefs } from '../prefs';
import { MaterialIcon } from '../MaterialIcon';
import { FeedSkeleton } from '../Skeleton';
import { useSyncNow } from '../syncSheet';
import { Icon } from '../Icon';
import { workoutTypeSuffix } from '../detail/workoutTypes';
import { GoalReachedTag } from '../detail/GoalReached';
import { useActivityIntent } from '../detail/prefetch';
import { ActivityTable } from '../ActivityTable';
import { dayAndTime } from '../dates';
import { asSport } from '../progress/more/data';
import { PHONE, useMedia } from '../media';

type Format = ReturnType<typeof formatters>;
const CHIPS = SPORTS.filter((s) => s !== 'other');

/**
 * The feed (OS-204, docs/web-redesign.md): the search, the sports as a segmented control, and the
 * activities grouped by month with each month's totals: a dense table from 600 px, the app's cards on a
 * phone; more pages as you scroll. The list is the screen, centred; opening an activity
 * navigates to it, with the way back and the previous and next activity above it. The chosen sport
 * lives in the URL (`?sport=run`), so going back to the feed keeps it, and the list keeps its scroll.
 */
export function Feed() {
  const match = useMatch('/activities/:id');
  // An activity's own pages (its matched activities, its analysis) take the list's place too, with
  // their own way back to the activity instead of the previous and next ones.
  const page = useMatch('/activities/:id/:page');
  const detail = match !== null || page !== null;
  const openId = Number(match?.params.id);
  const [params, setParams] = useSearchParams();
  const chosen = params.get('sport');
  const sport = (CHIPS as readonly string[]).includes(chosen ?? '') ? (chosen as Sport) : null;
  const filter = sport ? [sport] : undefined;

  const prefs = usePrefs();
  const format = useMemo(() => formatters(prefs), [prefs]);
  const feed = useInfiniteQuery(activitiesQuery(api, filter));
  const months = useQuery(monthsQuery(api, filter));
  const allMonths = useQuery({ ...monthsQuery(api), enabled: sport !== null });
  const items = feed.data?.pages.flatMap((page) => page.items) ?? [];
  const totals = new Map(months.data?.map((m) => [m.month, m]));

  const column = useRef<HTMLElement>(null);
  // The list is hidden while an activity is open, which resets its scroll: keep it and put it back.
  // A list just opened has nothing to put back: where it starts is the Shell's (see useScrollMemory).
  const scrolled = useRef(0);
  useLayoutEffect(() => {
    if (!detail && column.current && scrolled.current) column.current.scrollTop = scrolled.current;
  }, [detail]);
  const sentinel = useMoreOnScroll(column, () => {
    if (feed.hasNextPage && !feed.isFetchingNextPage) void feed.fetchNextPage();
  });

  const pick = (next: Sport | null) => {
    setParams(next ? { sport: next } : {}, { replace: true });
    column.current?.scrollTo?.({ top: 0 });
  };
  const search = params.toString() ? `?${params}` : '';
  const sync = useSyncNow();
  const navigate = useNavigate();
  const phone = useMedia(PHONE);

  const cards = items.map((activity, i) => {
    const start = localStart(activity.start_utc, activity.timezone);
    return { activity, start, month: start.slice(0, 7), index: i };
  });

  return (
    <div className={`feedwrap${detail ? ' detail' : ''}`}>
      <section
        className="feedcol"
        ref={column}
        onScroll={(event) => {
          if (!detail) scrolled.current = event.currentTarget.scrollTop;
        }}
      >
        <div className="feedinner">
          <div className="titlebar">
            <h1>
              {t('feed.title')} <Since months={sport ? allMonths.data : months.data} />
            </h1>
            {/* As the app's Activities header: sync and the training calendar. */}
            <button
              type="button"
              className="iconbtn labelled"
              aria-label={t('nav.sync')}
              title={t('nav.sync')}
              onClick={sync.start}
              aria-busy={sync.running}
            >
              <span className={sync.running ? 'spinning' : undefined}>
                <Icon name="sync" />
              </span>
              <span aria-hidden="true">{t('nav.sync')}</span>
            </button>
            {/* From 600 px the calendar has its own place in the rail. */}
            <Link
              to="/stats/calendar"
              className="iconbtn phone-only"
              aria-label={t('stats.calendar')}
              title={t('stats.calendar')}
            >
              <MaterialIcon name="calendar_month" />
            </Link>
          </div>
          <div className="feedtools">
            {/* As the app: the search bar, then the sports. It opens the search with the text, where
              the filters are. */}
            <form
              role="search"
              className="feedsearch"
              onSubmit={(event) => {
                event.preventDefault();
                const q = new FormData(event.currentTarget).get('q')?.toString().trim();
                void navigate(q ? `/search?q=${encodeURIComponent(q)}` : '/search');
              }}
            >
              <MaterialIcon name="search" />
              <input
                type="search"
                name="q"
                aria-label={t('nav.search')}
                placeholder={t('search.placeholder')}
                enterKeyHint="search"
              />
            </form>
            <div className="seg sports" role="group" aria-label={t('feed.sports')}>
              <button type="button" aria-pressed={sport === null} onClick={() => pick(null)}>
                {t('feed.all')}
              </button>
              {CHIPS.map((s) => (
                <button key={s} type="button" aria-pressed={sport === s} onClick={() => pick(s)}>
                  {t(`sport.${s}`)}
                </button>
              ))}
            </div>
          </div>

          {feed.isPending && <FeedSkeleton />}
          {feed.isError && !feed.data && (
            <p className="state" role="alert">
              {t('common.error')}
            </p>
          )}
          {feed.isSuccess && items.length === 0 && (
            <p className="state">{sport ? t('feed.emptySport') : t('feed.empty')}</p>
          )}

          {/* A phone keeps the app's cards; from 600 px the list is a table, a row per activity. */}
          {phone
            ? cards.map(({ activity, start, month, index }) => (
                <Fragment key={activity.id}>
                  {month !== cards[index - 1]?.month && (
                    <MonthHeader month={month} totals={totals.get(month)} format={format} />
                  )}
                  <Card activity={activity} start={start} search={search} format={format} />
                </Fragment>
              ))
            : items.length > 0 && (
                <ActivityTable
                  groups={groupByMonth(cards).map(({ month, items: rows }) => ({
                    key: month,
                    heading: <MonthHeader month={month} totals={totals.get(month)} format={format} />,
                    items: rows,
                  }))}
                  format={format}
                  search={search}
                  label={t('feed.title')}
                  date={dayAndTime}
                />
              )}

          <div ref={sentinel} />
          {feed.hasNextPage && (
            <button
              type="button"
              className="more"
              onClick={() => void feed.fetchNextPage()}
              disabled={feed.isFetchingNextPage}
            >
              {feed.isFetchingNextPage ? t('common.loading') : t('feed.more')}
            </button>
          )}
          {feed.isSuccess && !feed.hasNextPage && items.length > 0 && (
            <p className="state end">{t('feed.end')}</p>
          )}
        </div>
      </section>
      <section className="detailcol">
        {match && (
          <DetailNav
            items={items}
            openId={openId}
            search={search}
            more={feed.hasNextPage && !feed.isFetchingNextPage ? () => void feed.fetchNextPage() : null}
          />
        )}
        <Outlet />
      </section>
    </div>
  );
}

/**
 * Above an open activity, from 600 px (a phone has the app's floating buttons): the way back to the
 * list, and the activity above and below it in the list, so you can go through them without going back.
 * Reaching the last one loaded asks for the next page, so "Next" keeps going.
 */
function DetailNav({
  items,
  openId,
  search,
  more,
}: {
  items: ActivitySummary[];
  openId: number;
  search: string;
  more: (() => void) | null;
}) {
  const index = items.findIndex((a) => a.id === openId);
  const prev = index > 0 ? items[index - 1] : undefined;
  const next = index >= 0 ? items[index + 1] : undefined;
  const last = index >= 0 && index === items.length - 1;
  useEffect(() => {
    if (last) more?.();
  }, [last, more]);
  const name = (a: ActivitySummary) => a.name ?? t(`sport.${asSport(a.sport)}`);
  const step = (
    to: ActivitySummary | undefined,
    label: string,
    icon: 'chevron_left' | 'chevron_right',
    after: boolean,
  ) =>
    to ? (
      <Link
        to={{ pathname: `/activities/${to.id}`, search }}
        className="stepbtn"
        title={name(to)}
        aria-label={`${label}: ${name(to)}`}
      >
        {!after && <MaterialIcon name={icon} />}
        {label}
        {after && <MaterialIcon name={icon} />}
      </Link>
    ) : (
      <span className="stepbtn" aria-disabled="true">
        {!after && <MaterialIcon name={icon} />}
        {label}
        {after && <MaterialIcon name={icon} />}
      </span>
    );
  return (
    <nav className="detailnav" aria-label={t('feed.title')}>
      <Link to={{ pathname: '/activities', search }} className="stepbtn">
        <MaterialIcon name="chevron_left" />
        {t('nav.feed')}
      </Link>
      {index >= 0 && (
        <div className="steps">
          {step(prev, t('feed.prev'), 'chevron_left', false)}
          {step(next, t('feed.next'), 'chevron_right', true)}
        </div>
      )}
    </nav>
  );
}

/**
 * Calls `onMore` when the end of the list comes within 600 px of the scrolling column. Where there is
 * no IntersectionObserver (old browsers, tests), the "Load more" button is still there.
 */
function useMoreOnScroll(root: RefObject<HTMLElement | null>, onMore: () => void) {
  const sentinel = useRef<HTMLDivElement>(null);
  const latest = useRef(onMore);
  useEffect(() => {
    latest.current = onMore;
  });
  useEffect(() => {
    const target = sentinel.current;
    if (!target || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) latest.current();
      },
      { root: root.current, rootMargin: '0px 0px 600px 0px' },
    );
    observer.observe(target);
    return () => observer.disconnect();
  }, [root]);
  return sentinel;
}

function Since({ months }: { months: MonthTotals[] | undefined }) {
  const oldest = months?.at(-1);
  if (!months || !oldest) return null;
  const count = months.reduce((sum, m) => sum + m.count, 0);
  return (
    <span className="since">
      {t('feed.since', { count: count.toLocaleString(locale), year: oldest.month.slice(0, 4) })}
    </span>
  );
}

function MonthHeader({
  month,
  totals,
  format,
}: {
  month: string;
  totals: MonthTotals | undefined;
  format: Format;
}) {
  return (
    <h2 className="mhead">
      <b>{formatMonth(month, locale)}</b>
      {totals && (
        <span className="num">
          {t('feed.monthTotals', {
            count: totals.count,
            distance: Math.round(totals.distance_m / (format.unit === 'km' ? 1000 : 1609.344)).toLocaleString(
              locale,
            ),
            unit: format.unit,
            time: formatHoursMinutes(totals.moving_s),
          })}
        </span>
      )}
    </h2>
  );
}

/** The loaded activities in runs of one month each, in the list's order. */
function groupByMonth<T extends { month: string; activity: ActivitySummary }>(rows: T[]) {
  const groups: { month: string; items: ActivitySummary[] }[] = [];
  for (const row of rows) {
    const last = groups.at(-1);
    if (last?.month === row.month) last.items.push(row.activity);
    else groups.push({ month: row.month, items: [row.activity] });
  }
  return groups;
}

/** An activity on a phone, as the app's card: its sport's dot and name, three figures, its route. */
function Card({
  activity,
  start,
  search,
  format,
}: {
  activity: ActivitySummary;
  start: string;
  search: string;
  format: Format;
}) {
  const sport = asSport(activity.sport);
  const route = routeThumbnail(activity.route);
  const style = { '--sport': `var(--${sport})` } as CSSProperties;
  // Resting on the card fetches its page (OS-1013).
  const intent = useActivityIntent();
  return (
    <NavLink
      to={{ pathname: `/activities/${activity.id}`, search }}
      className={({ isActive }) => `card tap${isActive ? ' on' : ''}`}
      style={style}
      {...intent(activity.id)}
    >
      <div className="ctitle">
        <span className="sdot" />
        {activity.name ?? t(`sport.${sport}`)}
      </div>
      <div className="csub">
        {formatActivityDate(start, locale)}
        {workoutTypeSuffix(activity)}
        <GoalReachedTag goals={activity.goals_reached} />
      </div>
      <div className="cbody">
        <dl className="cstats num">
          {stats(activity, sport, format).map(([label, value]) => (
            <div key={label}>
              <dd>{value}</dd>
              <dt>{t(label)}</dt>
            </div>
          ))}
        </dl>
        {route && (
          <svg className="thumb" viewBox="0 0 88 64" aria-hidden="true">
            <polyline points={route} />
          </svg>
        )}
      </div>
    </NavLink>
  );
}

type Stat = [label: MessageKey, value: string];

/** Three figures per card: distance, time and pace (or speed); time and heart rate when there is no distance. */
function stats(a: ActivitySummary, sport: Sport, format: Format): Stat[] {
  const time = a.moving_s ?? a.duration_s;
  const hr: Stat | null = a.avg_hr ? ['feed.stat.hr', `${a.avg_hr} bpm`] : null;
  if (!a.distance_m) {
    const ascent: Stat | null = a.ascent_m ? ['feed.stat.ascent', format.elevation(a.ascent_m)] : null;
    return [['feed.stat.time', formatDuration(time)], hr, ascent].filter((s): s is Stat => s !== null);
  }
  const speed = time > 0 ? a.distance_m / time : 0;
  return [
    ['feed.stat.distance', format.distance(a.distance_m)],
    ['feed.stat.time', formatDuration(time)],
    usesPace(sport) ? ['feed.stat.pace', format.pace(speed)] : ['feed.stat.speed', format.speed(speed)],
  ];
}
