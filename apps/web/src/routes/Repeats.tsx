import {
  formatters,
  routeQuery,
  routesQuery,
  segmentQuery,
  segmentsQuery,
  SPORTS,
  type MessageKey,
  type Sport,
} from '@zankup/core';
import { useMutation, useQuery, useQueryClient, type UseQueryResult } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router';

import { api } from '../api';
import { Broken, Loop } from '../empty/art';
import '../empty/empty.css';
import { More } from '../home/Columns';
import { t } from '../i18n';
import { MaterialIcon } from '../MaterialIcon';
import { usePrefs } from '../prefs';
import type { Item, Time } from '../repeats/data';
import { Page } from '../repeats/Page';
import { PageSkeleton } from '../Skeleton';

const asSport = (value: string): Sport =>
  (SPORTS as readonly string[]).includes(value) ? (value as Sport) : 'other';

function useFormat() {
  const prefs = usePrefs();
  return useMemo(() => formatters(prefs), [prefs]);
}

/**
 * The one in the address, or the first. The list may be one kept on this device from before it was there:
 * without it, the list is asked for again before giving it up as `gone`.
 */
function useFound<T extends { id: number }>(list: UseQueryResult<T[]>, id: string | undefined) {
  const found = list.data?.find((item) => String(item.id) === id) ?? (id ? undefined : list.data?.[0]);
  const missing = !!list.data && !!id && !found;
  const [checked, setChecked] = useState<string>();
  const { refetch } = list;
  useEffect(() => {
    if (!missing) return;
    let here = true;
    void refetch({ cancelRefetch: false }).then(() => {
      if (here) setChecked(id);
    });
    return () => {
      here = false;
    };
  }, [missing, id, refetch]);
  const failed = list.isError || (missing && list.isPaused);
  return {
    found,
    failed,
    gone: missing && !failed && checked === id,
    waiting: list.isPending || (missing && !failed && checked !== id),
  };
}

/** The band without any route or segment, or when they did not come. */
function None({
  failed,
  busy,
  retry,
  title,
  lead,
}: {
  failed: boolean;
  busy: boolean;
  retry: () => void;
  title: MessageKey;
  lead: MessageKey;
}) {
  return (
    <div className="wrap emptyband">
      <div className="herotext" role={failed ? 'alert' : undefined}>
        <h1>{t(failed ? 'failed.title' : title)}</h1>
        <p className="lead">{t(failed ? 'failed.body' : lead)}</p>
        <div className="bandactions">
          {failed && (
            <button type="button" className="primary" onClick={retry} disabled={busy}>
              <MaterialIcon name="refresh" />
              {t('common.retry')}
            </button>
          )}
          <Link to="/activities">{t('repeats.toActivities')}</Link>
        </div>
      </div>
      <div className="emptyart">{failed ? <Broken /> : <Loop />}</div>
    </div>
  );
}

/** The routes done more than once (OS-309): the one in the address, or the first. */
export function Routes() {
  const { id } = useParams();
  const format = useFormat();
  const list = useQuery(routesQuery(api));
  const { found, failed, gone, waiting } = useFound(list, id);
  const detail = useQuery({ ...routeQuery(api, found?.id ?? 0), enabled: !!found });
  if (waiting) return <PageSkeleton cards={2} />;
  if (gone) return <Navigate to="/routes" replace />;
  const items = (list.data ?? []).map((r): Item => ({
    id: r.id,
    name: r.name ?? t(`sport.${asSport(r.sport)}`),
    track: r.route,
    precision: 5,
    distance: r.best.distance_m ? format.distance(r.best.distance_m) : null,
    count: r.count,
  }));
  const current = items.find((item) => item.id === found?.id);
  const pace = found ? asSport(found.sport) !== 'ride' : true;
  const times = detail.data?.activities.map((a): Time => ({
    activity: a.id,
    day: a.day,
    seconds: a.moving_s,
    hr: a.avg_hr,
    note: a.distance_m && a.moving_s ? format.speedFor(a.distance_m / a.moving_s, pace) : null,
  }));
  return (
    <Page
      base="/routes"
      items={items}
      current={current}
      about={current?.distance ?? undefined}
      times={times}
      failed={detail.isError}
      heading={t('repeats.everyTime')}
      empty={
        <None
          failed={failed}
          busy={list.isFetching}
          retry={() => void list.refetch()}
          title="empty.routes.title"
          lead="empty.routes.lead"
        />
      }
    >
      <p className="repeatsnote">{t('repeats.routeNote')}</p>
    </Page>
  );
}

/** Your segments (OS-325): the one in the address, or the first. */
export function Segments() {
  const { id } = useParams();
  const format = useFormat();
  const list = useQuery(segmentsQuery(api));
  const { found, failed, gone, waiting } = useFound(list, id);
  const detail = useQuery({ ...segmentQuery(api, found?.id ?? 0), enabled: !!found });
  if (waiting) return <PageSkeleton cards={2} />;
  if (gone) return <Navigate to="/segments" replace />;
  const items = (list.data ?? []).map((s): Item => ({
    id: s.id,
    name: s.name,
    track: s.track,
    precision: 6,
    distance: format.distance(s.distance_m),
    count: s.efforts,
  }));
  const current = items.find((item) => item.id === found?.id);
  const times = detail.data?.history.map((e): Time => ({
    activity: e.activity_id,
    day: e.day,
    seconds: e.elapsed_s,
    hr: e.avg_hr,
    note: e.avg_power ? `${e.avg_power} W` : null,
  }));
  const distance = current?.distance ?? '';
  const last = times?.at(-1);
  return (
    <Page
      base="/segments"
      items={items}
      current={current}
      about={
        found?.ascent_m == null
          ? distance
          : t('repeats.climb', { distance, climb: format.elevation(found.ascent_m) })
      }
      times={times}
      failed={detail.isError}
      heading={t('repeats.everyEffort')}
      empty={
        <None
          failed={failed}
          busy={list.isFetching}
          retry={() => void list.refetch()}
          title="empty.segments.title"
          lead="empty.segments.lead"
        />
      }
    >
      <div className="repeatsnote">
        <p>{t('repeats.segmentNote')}</p>
        <More to={last ? `/activities/${last.activity}` : '/activities'}>{t('repeats.mark')}</More>
      </div>
      {current && <Delete key={current.id} segment={current} />}
    </Page>
  );
}

/** Deleting a segment, asked first: it cannot be undone. */
function Delete({ segment }: { segment: Item }) {
  const [asking, setAsking] = useState(false);
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const remove = useMutation({
    mutationFn: async () => {
      const { error } = await api.DELETE('/api/segments/{segment_id}', {
        params: { path: { segment_id: segment.id } },
      });
      if (error) throw new Error('not deleted');
    },
    onSuccess: () => {
      void navigate('/segments', { replace: true });
      void queryClient.invalidateQueries({ queryKey: segmentsQuery(api).queryKey });
    },
  });
  if (!asking)
    return (
      <button type="button" className="repeatsdelete" onClick={() => setAsking(true)}>
        <MaterialIcon name="delete" />
        {t('segments.delete')}
      </button>
    );
  return (
    <div className="repeatsask" role="group" aria-label={t('segments.delete')}>
      <b>{t('repeats.askDelete', { name: segment.name })}</b>
      <div>
        <button type="button" className="sure" onClick={() => remove.mutate()} disabled={remove.isPending}>
          {t('repeats.delete')}
        </button>
        <button type="button" onClick={() => setAsking(false)} disabled={remove.isPending}>
          {t('repeats.keep')}
        </button>
      </div>
      {remove.isError && (
        <p className="warn" role="alert">
          {t('common.error')}
        </p>
      )}
    </div>
  );
}
