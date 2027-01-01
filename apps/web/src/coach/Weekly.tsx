import {
  bucketValue,
  formatHoursMinutes,
  volumeQuery,
  weekAt,
  weeklyReportsQuery,
  type Bucket,
  type WeeklyReport,
} from '@zankup/core';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import { api } from '../api';
import { neat } from '../home/neat';
import { locale, t } from '../i18n';
import { shortDate, useToday } from '../progress/fitness/data';
import { asSport, useFormat } from '../progress/more/data';

const WEEKS = 8;
const time = (seconds: number) => neat(formatHoursMinutes(seconds));

/** The report of the week picked among the last ones, the newest at first, with what was trained in it. */
export function Weekly({ canWrite }: { canWrite: boolean }) {
  const queryClient = useQueryClient();
  const today = useToday();
  const reports = useQuery(weeklyReportsQuery(api));
  // The finished weeks: this one has no report yet.
  const starts = Array.from({ length: WEEKS }, (_, i) => weekAt(WEEKS - i, today));
  const volume = useQuery(volumeQuery(api, { from: weekAt(WEEKS, today), to: weekAt(0, today) }, 'week'));
  const write = useMutation({
    mutationFn: async () => {
      const { data, error } = await api.POST('/api/ai/weekly', { body: {} });
      if (!data) throw new Error(String((error as { detail?: unknown } | undefined)?.detail ?? 'error'));
      return data;
    },
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: weeklyReportsQuery(api).queryKey }),
  });
  const [picked, setPicked] = useState<string | null>(null);
  const report = reports.data?.find((r) => r.week_start === picked) ?? reports.data?.[0];
  const buckets = new Map(((volume.data ?? []) as Bucket[]).map((b) => [b.start, b]));
  const weeks = starts.map((start) => ({
    start,
    moving: buckets.get(start)?.totals.moving_s ?? 0,
    report: reports.data?.find((r) => r.week_start === start),
  }));
  const most = Math.max(...weeks.map((w) => w.moving), 1);
  const week = report && buckets.get(report.week_start);
  return (
    <section className="hero weekreport">
      <div className="wrap">
        <div className="weektop">
          <div className="herotext">
            {report && <p className="herodate">{t('weekly.of', { date: longDate(report.week_start) })}</p>}
            {report?.status === 'done' ? (
              <>
                <h1 lang={report.language}>{report.headline}</h1>
                <p className="lead" lang={report.language}>
                  {report.summary}
                </p>
              </>
            ) : (
              <>
                <h1>{t('coach.title')}</h1>
                {reports.data && <Missing report={report} />}
                {reports.isError && <p role="alert">{t('common.error')}</p>}
              </>
            )}
            {/* Writing it by hand only when there is none yet; Monday's comes on its own. */}
            {reports.data && !report && canWrite && (
              <button type="button" onClick={() => write.mutate()} disabled={write.isPending}>
                {write.isPending ? t('coach.thinking') : t('weekly.generate')}
              </button>
            )}
            {write.isError && <p role="alert">{t('weekly.failed')}</p>}
            {week && <Facts week={week} />}
          </div>
          {weeks.some((w) => w.moving > 0) && (
            <div>
              <div className="weekpick" role="group" aria-label={t('weekly.pick')}>
                {weeks.map((w) => (
                  <button
                    key={w.start}
                    type="button"
                    aria-pressed={w.start === report?.week_start}
                    aria-label={`${t('weekly.week', { date: shortDate(w.start) })}, ${time(w.moving)}`}
                    disabled={!w.report}
                    onClick={() => setPicked(w.start)}
                  >
                    <i style={{ height: `${(w.moving / most) * 100}%` }} />
                    <span>{shortDate(w.start)}</span>
                  </button>
                ))}
              </div>
              <p className="herodate">{t(reports.data?.length ? 'weekly.hoursPick' : 'weekly.hours')}</p>
            </div>
          )}
        </div>
        {report?.status === 'done' && report.recommendation && (
          <p className="weeknext">
            <b>{t('weekly.next')}</b> <span lang={report.language}>{report.recommendation}</span>
          </p>
        )}
      </div>
    </section>
  );
}

const longDate = (iso: string) =>
  new Date(`${iso}T12:00:00`).toLocaleDateString(locale, { day: 'numeric', month: 'long' });

/** Why there is no report to read. */
function Missing({ report }: { report: WeeklyReport | undefined }) {
  if (!report) return <p className="lead">{t('weekly.none')}</p>;
  if (report.status === 'failed')
    return (
      <p className="lead" role="alert">
        {t('weekly.failed')}
      </p>
    );
  return <p className="lead">{t('weekly.pending')}</p>;
}

/** What was trained that week: the time, the activities and the distance running and riding. */
function Facts({ week }: { week: Bucket }) {
  const format = useFormat();
  const distance = (sport: string) => bucketValue(week, 'distance', sport, asSport);
  const facts = [
    [time(week.totals.moving_s), t('weekly.time')],
    [String(week.totals.count), t('weekly.activities', { count: week.totals.count })],
    ...(['run', 'ride'] as const)
      .filter((sport) => distance(sport) > 0)
      .map((sport) => [neat(format.distance(distance(sport))), t(`weekly.${sport}`)]),
  ];
  return (
    <dl className="weekfacts">
      {facts.map(([value, label]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}
