import {
  calendarQuery,
  formatDuration,
  formatHoursMinutes,
  formatters,
  heatmapQuery,
  SPORTS,
  themes,
  type CalendarDay,
  type Sport,
} from '@zankup/core';
import { useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router';

import { api } from '../api';
import { useActivityIntent } from '../detail/prefetch';
import { TrackMap } from '../detail/TrackMap';
import { locale, t } from '../i18n';
import { ViewSwitch } from '../feed/ViewSwitch';
import { usePrefs } from '../prefs';
import { MaterialIcon } from '../MaterialIcon';
import { SportGlyph } from '../SportIcon';
import { day } from '../stats/format';
import { useResolvedTheme } from '../theme';
import { ChartSkeleton, Pulse } from '../Skeleton';

const asSport = (value: string): Sport =>
  (SPORTS as readonly string[]).includes(value) ? (value as Sport) : 'other';

const iso = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/**
 * Training calendar (OS-326): a month of weeks, one bubble per activity sized by its effort and
 * coloured by sport, the form of each day and the week's totals. Click opens the activity; dragging
 * across days sums the selection.
 */
export function TrainingCalendar() {
  const [params, setParams] = useSearchParams();
  const now = new Date();
  const month = params.get('month') ?? `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const [year, monthNumber] = month.split('-').map(Number);
  const y = year ?? now.getFullYear();
  const m = monthNumber ?? now.getMonth() + 1;
  const first = new Date(y, m - 1, 1);
  const start = new Date(first);
  start.setDate(1 - ((first.getDay() + 6) % 7)); // back to Monday
  const end = new Date(y, m, 1);
  end.setDate(end.getDate() + ((7 - ((end.getDay() + 6) % 7)) % 7));
  const days = useQuery(calendarQuery(api, { from: iso(start), to: iso(end) }));
  const prefs = usePrefs();
  const format = useMemo(() => formatters(prefs), [prefs]);
  const [selection, setSelection] = useState<[number, number] | null>(null);
  const [dragging, setDragging] = useState(false);
  // Resting on a day fetches its activities' pages (OS-1013).
  const intent = useActivityIntent();
  const shift = (delta: number) => {
    const d = new Date(y, m - 1 + delta, 1);
    setParams(
      { month: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}` },
      { replace: true },
    );
    setSelection(null);
  };
  const list = days.data ?? [];
  const today = iso(new Date());
  const weeks: CalendarDay[][] = [];
  for (let i = 0; i < list.length; i += 7) weeks.push(list.slice(i, i + 7));
  const heaviest = Math.max(1, ...list.flatMap((d) => d.activities.map((a) => a.load ?? 0)));
  // One scale for the month, so the weeks' bars compare with each other.
  const busiest = Math.max(1, ...list.map((d) => moving(d.activities)));
  const total = (span: CalendarDay[]) => {
    const acts = span.flatMap((d) => d.activities);
    return `${acts.length} · ${format.distance(acts.reduce((s, a) => s + (a.distance_m ?? 0), 0))} · ${formatHoursMinutes(acts.reduce((s, a) => s + a.moving_s, 0))}`;
  };
  const selected = selection ? list.slice(Math.min(...selection), Math.max(...selection) + 1) : [];
  return (
    <section className="page calendar">
      <div className="statshead">
        <h1>{t('calendar.title')}</h1>
        <ViewSwitch />
        <div className="actions">
          <button type="button" onClick={() => shift(-1)} aria-label={t('calendar.prev')}>
            <MaterialIcon name="chevron_left" />
          </button>
          <b className="month">{first.toLocaleDateString(locale, { month: 'long', year: 'numeric' })}</b>
          <button type="button" onClick={() => shift(1)} aria-label={t('calendar.next')}>
            <MaterialIcon name="chevron_right" />
          </button>
        </div>
      </div>
      {selected.length > 1 && (
        <p className="note" role="status">
          {t('calendar.selection', { days: selected.length, summary: total(selected) })}
        </p>
      )}
      <div
        className="calgrid"
        role="grid"
        onPointerUp={() => setDragging(false)}
        onPointerLeave={() => setDragging(false)}
      >
        <div className="calrow head" role="row">
          {Array.from({ length: 7 }, (_, i) => (
            <span key={i} role="columnheader">
              {new Date(2024, 0, 1 + i).toLocaleDateString(locale, { weekday: 'short' })}
            </span>
          ))}
          <span role="columnheader">{t('calendar.week')}</span>
        </div>
        {weeks.map((week, w) => (
          <div className="calrow" role="row" key={week[0]?.day ?? w}>
            {week.map((d, i) => {
              const index = w * 7 + i;
              const inMonth = new Date(`${d.day}T12:00:00`).getMonth() === m - 1;
              const isSelected =
                selection && index >= Math.min(...selection) && index <= Math.max(...selection);
              const rest = intent(d.activities.map((a) => a.id));
              return (
                <div
                  key={d.day}
                  role="gridcell"
                  className={`calday${inMonth ? '' : ' out'}${isSelected ? ' sel' : ''}${d.day === today ? ' today' : ''}`}
                  onPointerDown={() => {
                    setSelection([index, index]);
                    setDragging(true);
                  }}
                  onPointerEnter={(event) => {
                    rest.onPointerEnter(event);
                    if (dragging && selection) setSelection([selection[0], index]);
                  }}
                  onPointerLeave={rest.onPointerLeave}
                >
                  <span className="dnum">{new Date(`${d.day}T12:00:00`).getDate()}</span>
                  {d.tsb != null && (
                    <span className={`tsb ${d.tsb >= 0 ? 'pos' : 'neg'}`} title={t('stats.tsb')}>
                      {d.tsb > 0 ? '+' : ''}
                      {d.tsb.toFixed(0)}
                    </span>
                  )}
                  <span className="bubbles">
                    {d.activities.map((a) => {
                      const size = 14 + 22 * Math.sqrt((a.load ?? 10) / heaviest);
                      return (
                        <Link
                          key={a.id}
                          to={`/activities/${a.id}`}
                          className="bubble"
                          style={{
                            width: size,
                            height: size,
                            ['--sport' as string]: `var(--${asSport(a.sport)})`,
                          }}
                          title={`${a.name ?? t(`sport.${asSport(a.sport)}`)} · ${formatDuration(a.moving_s)}`}
                          aria-label={`${a.name ?? t(`sport.${asSport(a.sport)}`)} · ${formatDuration(a.moving_s)}`}
                          onPointerDown={(e) => e.stopPropagation()}
                          onTouchStart={intent(a.id).onTouchStart}
                          onFocus={intent(a.id).onFocus}
                        >
                          <SportGlyph sport={asSport(a.sport)} />
                        </Link>
                      );
                    })}
                  </span>
                </div>
              );
            })}
            <WeekSummary week={week} busiest={busiest} distance={format.distance} />
          </div>
        ))}
      </div>
    </section>
  );
}

const moving = (acts: CalendarDay['activities']) => acts.reduce((s, a) => s + a.moving_s, 0);

/**
 * The week at the end of its row: the distance first, the time and the number of activities under it,
 * and a bar for each day — its activities stacked in their sport's colour, on the month's scale.
 */
function WeekSummary({
  week,
  busiest,
  distance,
}: {
  week: CalendarDay[];
  busiest: number;
  distance: (metres: number) => string;
}) {
  const acts = week.flatMap((d) => d.activities);
  const metres = acts.reduce((s, a) => s + (a.distance_m ?? 0), 0);
  const time = formatHoursMinutes(moving(acts));
  const count = t('calendar.activities', { count: acts.length });
  return (
    <div className={`calweek${acts.length ? '' : ' empty'}`} role="gridcell">
      <b className="wmain num">{acts.length === 0 ? '—' : metres > 0 ? distance(metres) : time}</b>
      <span className="wmeta num">{metres > 0 ? `${time} · ${count}` : count}</span>
      <span className="wbars" role="img" aria-label={t('calendar.daily')}>
        {week.map((d) => (
          <span key={d.day} title={`${day(d.day)} · ${formatHoursMinutes(moving(d.activities))}`}>
            {d.activities.map((a) => (
              <i
                key={a.id}
                style={{
                  height: `${(a.moving_s / busiest) * 100}%`,
                  background: `var(--${asSport(a.sport)})`,
                }}
              />
            ))}
          </span>
        ))}
      </span>
    </div>
  );
}

/**
 * The personal heatmap (OS-310), as the app's (OS-520): every route with GPS on a map that fills the
 * screen under the title, the sports as chips on its left (#290) and the number of routes at its foot.
 */
export function Heatmap() {
  const [params, setParams] = useSearchParams();
  const sport = params.get('sport');
  const routes = useQuery(heatmapQuery(api, {}, sport ? [sport] : undefined));
  const theme = useResolvedTheme();
  const count = routes.data?.routes.length ?? 0;
  const pick = (value: string | null) => setParams(value ? { sport: value } : {}, { replace: true });
  return (
    <section className="page heatmap">
      <div className="titlebar">
        <h1>{t('heatmap.title')}</h1>
      </div>
      <div className="heatwrap">
        {routes.isPending ? (
          <Pulse>
            <ChartSkeleton height={400} />
          </Pulse>
        ) : count > 0 ? (
          <TrackMap
            key={sport ?? ''}
            tracks={routes.data?.routes ?? []}
            colour={themes[theme].run}
            theme={theme}
            heat
            height="100%"
          />
        ) : (
          <p className="note">{t('heatmap.note')}</p>
        )}
        <div className="chips heatchips" role="group" aria-label={t('feed.sports')}>
          <button type="button" className="chip" aria-pressed={!sport} onClick={() => pick(null)}>
            {t('feed.all')}
          </button>
          {(['run', 'ride', 'walk'] as const).map((s) => (
            <button key={s} type="button" className="chip" aria-pressed={sport === s} onClick={() => pick(s)}>
              {t(`sport.${s}`)}
            </button>
          ))}
        </div>
        {count > 0 && (
          <p className="heatcount" title={t('heatmap.note')}>
            {t('heatmap.count', { count })}
          </p>
        )}
      </div>
    </section>
  );
}
