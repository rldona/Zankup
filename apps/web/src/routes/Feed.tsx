import {
  activitiesQuery,
  formatHoursMinutes,
  formatMonth,
  formatters,
  localStart,
  monthsQuery,
  SPORTS,
  type ActivitySummary,
  type MonthTotals,
  type Sport,
} from '@zankup/core';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { Link, Outlet, useMatch, useNavigate, useSearchParams } from 'react-router';

import { api } from '../api';
import { EmptyFeed, GhostRows } from '../empty/EmptyFeed';
import { locale, t } from '../i18n';
import { useWelcomeState } from '../sample/useWelcomeState';
import { usePrefs } from '../prefs';
import { MaterialIcon } from '../MaterialIcon';
import { SportGlyph } from '../SportIcon';
import { FeedSkeleton } from '../Skeleton';
import { useSyncNow } from '../syncSheet';
import { Icon } from '../Icon';
import { DESKTOP, useMedia } from '../media';
import { asSport, type Format } from '../progress/more/data';
import { ActivityRow } from '../feed/ActivityRow';
import { Preview } from '../feed/Preview';
import { useLoads } from '../feed/useLoads';
import { ViewSwitch } from '../feed/ViewSwitch';
import '../feed/feed.css';

const CHIPS = SPORTS.filter((s) => s !== 'other');

/**
 * The feed (OS-204): the month in a sentence, the sports, a line per activity grouped by month with each
 * month's totals, a preview beside them on a desktop, and more pages as you scroll. The list is the screen, centred; opening an activity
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
  const state = useWelcomeState();
  const navigate = useNavigate();
  const empty = feed.isSuccess && items.length === 0 && !sport;

  const cards = items.map((activity, i) => {
    const start = localStart(activity.start_utc, activity.timezone);
    return { activity, start, month: start.slice(0, 7), index: i };
  });

  const loads = useLoads([...new Set(cards.map((c) => c.month))]);
  const heaviest = Math.max(1, ...items.map((a) => loads.get(a.id) ?? 0));
  // The preview follows the pointer and the focus; before either, the latest activity.
  const desktop = useMedia(DESKTOP);
  const [shown, setShown] = useState<number | null>(null);
  const preview = desktop ? (items.find((a) => a.id === shown) ?? items[0]) : undefined;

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
          <header className="feedhead">
            <div className={empty ? 'emptyfeed' : undefined}>
              {empty ? (
                <EmptyFeed state={state} />
              ) : (
                <>
                  <Headline months={months.data} format={format} />
                  <div className="feedlinks">
                    <Link to="/routes">
                      {t('routes.title')}
                      <MaterialIcon name="chevron_right" />
                    </Link>
                    <Link to="/segments">
                      {t('segments.title')}
                      <MaterialIcon name="chevron_right" />
                    </Link>
                  </div>
                </>
              )}
            </div>
            <div className="feedtools">
              <button
                type="button"
                className="iconbtn"
                aria-label={t('nav.sync')}
                title={t('nav.sync')}
                onClick={sync.start}
                aria-busy={sync.running}
              >
                <span className={sync.running ? 'spinning' : undefined}>
                  <Icon name="sync" />
                </span>
              </button>
              <ViewSwitch />
            </div>
          </header>
          {empty ? (
            <GhostRows />
          ) : (
            <div className="feedfilters">
              {/* The search bar opens the search with the text, where the filters are. */}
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
              <div className="chips" role="group" aria-label={t('feed.sports')}>
                <button
                  type="button"
                  className="chip"
                  aria-pressed={sport === null}
                  onClick={() => pick(null)}
                >
                  {t('feed.all')}
                </button>
                {CHIPS.map((s) => (
                  <button
                    key={s}
                    type="button"
                    className="chip"
                    aria-pressed={sport === s}
                    onClick={() => pick(s)}
                  >
                    <SportGlyph sport={s} />
                    {t(`sport.${s}`)}
                  </button>
                ))}
              </div>
            </div>
          )}

          {feed.isPending && <FeedSkeleton />}
          {feed.isError && !feed.data && (
            <div className="state" role="alert">
              <p>{t('failed.title')}</p>
              <button type="button" onClick={() => void feed.refetch()} disabled={feed.isFetching}>
                {t('common.retry')}
              </button>
            </div>
          )}
          {feed.isSuccess && items.length === 0 && sport && <p className="state">{t('feed.emptySport')}</p>}

          <div className={`feedcols${preview ? ' wide' : ''}`}>
            <div className="feedlist">
              {cards.map(({ activity, start, month, index }) => (
                <Fragment key={activity.id}>
                  {/* The month in the title needs no header of its own. */}
                  {month !== cards[index - 1]?.month && month !== months.data?.[0]?.month && (
                    <MonthHeader month={month} totals={totals.get(month)} format={format} />
                  )}
                  <ActivityRow
                    activity={activity}
                    start={start}
                    search={search}
                    format={format}
                    load={loads.get(activity.id) ?? null}
                    heaviest={heaviest}
                    on={preview?.id === activity.id}
                    onShow={desktop ? setShown : null}
                  />
                </Fragment>
              ))}
            </div>
            {preview && (
              <Preview
                activity={preview}
                search={search}
                format={format}
                load={loads.get(preview.id) ?? null}
              />
            )}
          </div>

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

const inUnit = (metres: number, format: Format) =>
  Math.round(metres / (format.unit === 'km' ? 1000 : 1609.344)).toLocaleString(locale);

const capital = (text: string) => text.charAt(0).toLocaleUpperCase(locale) + text.slice(1);

/** The month's name, with its year unless it is this one. */
const monthName = (month: string, thisYear: string) =>
  capital(
    month.startsWith(thisYear)
      ? new Date(`${month}-15T12:00:00`).toLocaleDateString(locale, { month: 'long' })
      : formatMonth(month, locale),
  );

/**
 * The latest month in a sentence, its totals, and where the month before it ended: in time, which adds
 * up across sports. That comparison is only for the month under way.
 */
function Headline({ months, format }: { months: MonthTotals[] | undefined; format: Format }) {
  const latest = months?.[0];
  if (!months || !latest) return <h1>{t('feed.title')}</h1>;
  const now = new Date();
  const key = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  const thisYear = String(now.getFullYear());
  const before =
    latest.month === key(now)
      ? months.find((m) => m.month === key(new Date(now.getFullYear(), now.getMonth() - 1, 1)))
      : undefined;
  const time = formatHoursMinutes(latest.moving_s);
  const oldest = months.at(-1) ?? latest;
  return (
    <>
      <h1>{t('feed.headline', { month: monthName(latest.month, thisYear), count: latest.count })}</h1>
      <p>
        {latest.distance_m > 0
          ? t('feed.headlineTotals', { distance: inUnit(latest.distance_m, format), unit: format.unit, time })
          : t('feed.headlineTime', { time })}{' '}
        {before &&
          `${t('feed.monthBefore', { month: monthName(before.month, thisYear), time: formatHoursMinutes(before.moving_s) })} `}
        {months.length > 1 &&
          `${t('feed.since', { count: months.reduce((sum, m) => sum + m.count, 0).toLocaleString(locale), year: oldest.month.slice(0, 4) })}.`}
      </p>
    </>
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
            distance: inUnit(totals.distance_m, format),
            unit: format.unit,
            time: formatHoursMinutes(totals.moving_s),
          })}
        </span>
      )}
    </h2>
  );
}
