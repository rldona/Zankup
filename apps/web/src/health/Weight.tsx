/**
 * Weight over time (OS-1009, as the app's #294 and #297): the row on Health after the trends (the
 * latest weighing, how it moved in 30 days and the last 90 days as a line; with none yet, it asks for
 * the first) and its page, /health/weight: the line over a month to all time with the day under the
 * pointer read out, every weighing newest first in a table with its step from the one before, and
 * adding, changing and deleting one in a dialog. The latest weighing is the profile's weight.
 */
import {
  commonTokens,
  dailyWeights,
  parseWeight,
  queryKeys,
  themes,
  tightScale,
  weightChange,
  weightHistory,
  weightQuery,
  weightRangeStart,
  WEIGHT_RANGES,
  type ThemeName,
  type Weighing,
  type WeightRange,
} from '@zankup/core';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { EChartsType } from 'echarts/core';
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router';

import { api } from '../api';
import { EChart } from '../charts/EChart';
import { pointToIndex, resample } from '../charts/resample';
import { Modal } from '../detail/Tools';
import { t } from '../i18n';
import { MaterialIcon } from '../MaterialIcon';
import { Trend } from '../charts/static';
import { CardSkeleton, ChartSkeleton, Pulse } from '../Skeleton';
import { useResolvedTheme } from '../theme';
import { localToday } from '../week/today';
import { daysBetween, kg, longDay, shortDay, signed } from './weightFormat';
import './weight.css';

const palette = (theme: ThemeName) => ({ ...commonTokens, ...themes[theme] });

/** About six places across `count` days for their dates. */
const sixDates = (count: number) => {
  const step = Math.max(1, Math.ceil(count / 6));
  const out: number[] = [];
  for (let i = 0; i < count; i += step) out.push(i);
  return out;
};

const back = (today: string, days: number) => {
  const d = new Date(`${today}T12:00:00`);
  d.setDate(d.getDate() - days);
  return localToday(d);
};

/**
 * The weight's line, with its axes and the day under the pointer: 1.5 px in the accent, no fill, and
 * a dot only on the latest weighing (docs/web-redesign.md).
 */
function WeightLine({
  days,
  values,
  height,
  summary,
  onPick,
}: {
  days: string[];
  values: (number | null)[];
  height: number;
  summary: string;
  onPick: (index: number | null) => void;
}) {
  const theme = useResolvedTheme();
  const option = useMemo(() => {
    const c = palette(theme);
    const shown = values.filter((v): v is number => v != null);
    // From the tightest round value under the lowest weighing to the one over the highest, with a
    // kilo of room on each side: the line does not run along an edge, and the steps stay at half a
    // kilo or more (a quarter would be written rounded, 94,3 and 93,8).
    const axis = tightScale([Math.min(...shown) - 1, Math.max(...shown) + 1]);
    const [min, max] = axis.domain;
    const interval = (max - min) / Math.max(1, axis.ticks.length - 1);
    let lastIndex = -1;
    values.forEach((v, i) => {
      if (v != null) lastIndex = i;
    });
    return {
      animationDurationUpdate: 500,
      grid: { left: 44, right: 16, top: 16, bottom: 28 },
      // Moved only by the pointer below, onto the days.
      tooltip: {
        trigger: 'axis',
        triggerOn: 'none',
        showContent: false,
        axisPointer: { type: 'line', lineStyle: { color: c.muted, width: 1 } },
      },
      xAxis: {
        // The days by their place, so the line can be drawn between them (see charts/resample).
        type: 'value',
        min: 0,
        max: Math.max(1, days.length - 1),
        axisLine: { show: false },
        axisTick: { show: false },
        splitLine: { show: false },
        // About six dates across the range, not one per day.
        axisLabel: {
          customValues: sixDates(days.length),
          formatter: (i: number) => shortDay(days[Math.round(i)] ?? ''),
          hideOverlap: true,
        },
      },
      yAxis: {
        type: 'value',
        min,
        max,
        interval,
        axisLabel: { formatter: kg },
      },
      // The line morphs from one range to another; the days are drawn afresh.
      series: [
        {
          id: 'weight',
          type: 'line',
          data: resample(values),
          symbol: 'none',
          silent: true,
          lineStyle: { color: c.accent, width: 1.5, join: 'round', cap: 'round' },
          emphasis: { disabled: true },
        },
        {
          id: `days:${days.length}`,
          type: 'scatter',
          data: values.map((v, i) => [i, v == null ? null : Math.round(v * 100) / 100]),
          symbol: (_: unknown, params: { dataIndex: number }) =>
            params.dataIndex === lastIndex ? 'circle' : 'none',
          symbolSize: 6,
          itemStyle: { color: c.accent },
        },
      ],
    };
  }, [days, values, theme]);
  const count = useRef(days.length);
  useEffect(() => {
    count.current = days.length;
  });
  const ready = useCallback(
    (chart: EChartsType) =>
      pointToIndex(chart, { count: () => count.current, seriesIndex: () => 1, onIndex: onPick }),
    [onPick],
  );
  return (
    <EChart
      option={option}
      theme={theme}
      height={height}
      summary={summary}
      onReady={ready}
      className="wchart"
    />
  );
}

/** Health's Weight card: the latest weighing, its change in 30 days and the last 90 days; it opens the page. */
export function WeightCard() {
  const weight = useQuery(weightQuery(api));
  const [today] = useState(localToday);
  const data = weight.data;
  const line = useMemo(() => {
    if (!data) return null;
    const from = back(today, 90);
    return { days: daysBetween(from, today), values: dailyWeights(data, from, today) };
  }, [data, today]);
  if (weight.isPending)
    return (
      <Pulse>
        <CardSkeleton lines={1} />
      </Pulse>
    );
  if (!data || !line) return null;
  const latest = data.at(-1);
  const moved = weightChange(data, back(today, 30));
  const shown = line.values.filter((v): v is number => v != null);
  return (
    <Link
      to="/health/weight"
      className="hrow wrow"
      aria-label={latest ? `${t('weight.title')}, ${kg(latest.weight_kg)} kg` : t('weight.title')}
      title={t('weight.open')}
    >
      <span className="wname">
        <span className="hlabel">{t('weight.title')}</span>
        {latest ? (
          <>
            <b className="hvalue num">{kg(latest.weight_kg)} kg</b>
            {moved != null && <span className="hnote">{t('weight.change30', { value: signed(moved) })}</span>}
          </>
        ) : (
          <span className="hnote">{t('weight.empty')}</span>
        )}
      </span>
      <span className="wtrend">
        {shown.length > 1 && <Trend values={shown} width={600} height={44} stretch />}
      </span>
      <span className="hchev">
        <MaterialIcon name="chevron_right" />
      </span>
    </Link>
  );
}

type Editing = { day: string; weight: string; old?: string };

/** /health/weight: the line over the range chosen, the history, and adding, changing or deleting a weighing. */
export function WeightPage() {
  const weight = useQuery(weightQuery(api));
  const client = useQueryClient();
  const [today] = useState(localToday);
  const [range, setRange] = useState<WeightRange>('3m');
  const [editing, setEditing] = useState<Editing | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [picked, setPicked] = useState<number | null>(null);

  const weighings = useMemo(() => weight.data ?? [], [weight.data]);
  const from = weightRangeStart(range, today, weighings);
  const days = useMemo(() => daysBetween(from, today), [from, today]);
  const values = useMemo(() => dailyWeights(weighings, from, today), [weighings, from, today]);
  const history = useMemo(() => weightHistory(weighings), [weighings]);
  const latest = weighings.at(-1);
  const moved = weightChange(weighings, from);
  const shown = values.filter((v) => v != null).length;

  const changed = () =>
    Promise.all([
      client.invalidateQueries({ queryKey: weightQuery(api).queryKey }),
      client.invalidateQueries({ queryKey: queryKeys.me }),
    ]);
  const remove = useMutation({
    mutationFn: async (day: string) => {
      const { error } = await api.DELETE('/api/weight/{day}', { params: { path: { day } } });
      if (error) throw new Error('delete');
    },
    onSuccess: async () => {
      setDeleting(null);
      await changed();
    },
  });

  const add = () => setEditing({ day: today, weight: latest ? kg(latest.weight_kg) : '' });
  const pickedDay = picked != null ? days[picked] : undefined;
  const pickedValue = picked != null ? values[picked] : undefined;

  return (
    <section className="page health weightpage">
      <div className="titlebar">
        <h1>{t('weight.title')}</h1>
        <button type="button" className="primary" onClick={add}>
          <MaterialIcon name="add" />
          {t('weight.add')}
        </button>
      </div>

      {weight.isPending && (
        <Pulse>
          <ChartSkeleton height={280} />
        </Pulse>
      )}
      {weight.isError && (
        <p className="warn" role="alert">
          {t('common.error')}
        </p>
      )}
      {weight.isSuccess && !latest && (
        <div className="panel empty">
          <p>{t('weight.empty')}</p>
          <div className="actions">
            <button type="button" className="primary" onClick={add}>
              {t('weight.add')}
            </button>
          </div>
        </div>
      )}

      {latest && (
        <>
          <div className="wtop">
            <div className="wreadout" aria-live="polite">
              {pickedDay && pickedValue != null ? (
                <>
                  <b className="hero num">{kg(pickedValue)} kg</b>
                  <span className="note">{longDay(pickedDay)}</span>
                </>
              ) : (
                <>
                  <b className="hero num">{kg(latest.weight_kg)} kg</b>
                  <span className="note">{t('weight.latestOn', { day: longDay(latest.day) })}</span>
                </>
              )}
            </div>
            {moved != null && <p className="note wmoved">{t('weight.change', { value: signed(moved) })}</p>}
          </div>
          {shown > 0 && (
            <WeightLine
              days={days}
              values={values}
              height={240}
              summary={`${t('weight.title')} ${kg(latest.weight_kg)} kg`}
              onPick={setPicked}
            />
          )}
          <div className="seg wranges" role="group" aria-label={t('stats.period')}>
            {WEIGHT_RANGES.map((r) => (
              <button
                key={r}
                type="button"
                aria-pressed={r === range}
                onClick={() => {
                  setRange(r);
                  setPicked(null);
                }}
              >
                {t(`weight.range.${r}`)}
              </button>
            ))}
          </div>

          <section className="whistory">
            <h2>{t('weight.history')}</h2>
            <table>
              <thead>
                <tr>
                  <th>{t('weight.date')}</th>
                  <th className="num">{t('weight.step')}</th>
                  <th className="num">{t('weight.title')}</th>
                  <th>
                    <span className="visually-hidden">{t('common.delete')}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {history.map((w) => (
                  <tr key={w.day}>
                    <td>
                      <button
                        type="button"
                        className="wedit"
                        title={t('weight.edit')}
                        aria-label={`${t('weight.edit')}: ${longDay(w.day)}, ${kg(w.weight_kg)} kg`}
                        onClick={() => setEditing({ day: w.day, weight: kg(w.weight_kg), old: w.day })}
                      >
                        {longDay(w.day)}
                      </button>
                    </td>
                    <td className="note num">{w.step != null && w.step !== 0 ? signed(w.step) : ''}</td>
                    <td className="num">
                      <b>{kg(w.weight_kg)} kg</b>
                    </td>
                    <td className="wdel">
                      <button
                        type="button"
                        className="iconbtn"
                        aria-label={`${t('common.delete')}: ${longDay(w.day)}`}
                        title={t('common.delete')}
                        onClick={() => setDeleting(w.day)}
                      >
                        <MaterialIcon name="delete" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="hnote">{t('weight.profileNote')}</p>
          </section>
        </>
      )}

      {editing && (
        <WeighingDialog
          editing={editing}
          today={today}
          onClose={() => setEditing(null)}
          onSaved={async () => {
            setEditing(null);
            await changed();
          }}
        />
      )}
      {deleting && (
        <Modal title={t('common.delete')} onClose={() => setDeleting(null)}>
          <p>{t('weight.deleteAsk', { day: longDay(deleting) })}</p>
          {remove.isError && (
            <p className="note" role="alert">
              {t('common.error')}
            </p>
          )}
          <div className="actions end">
            <button type="button" onClick={() => setDeleting(null)}>
              {t('common.cancel')}
            </button>
            <button
              type="button"
              className="danger"
              disabled={remove.isPending}
              onClick={() => remove.mutate(deleting)}
            >
              <MaterialIcon name="delete" />
              {t('common.delete')}
            </button>
          </div>
        </Modal>
      )}
    </section>
  );
}

/** A weighing to add or change: its weight and its day (one a day: a second replaces it). */
function WeighingDialog({
  editing,
  today,
  onClose,
  onSaved,
}: {
  editing: Editing;
  today: string;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const [weight, setWeight] = useState(editing.weight);
  const [day, setDay] = useState(editing.day);
  const value = parseWeight(weight);
  const valid = value != null && /^\d{4}-\d{2}-\d{2}$/.test(day) && day <= today;
  const save = useMutation({
    mutationFn: async (w: Weighing) => {
      const { error } = await api.PUT('/api/weight', { body: w });
      if (error) throw new Error('save');
      // A weighing moved to another day leaves the old one.
      if (editing.old && editing.old !== w.day)
        await api.DELETE('/api/weight/{day}', { params: { path: { day: editing.old } } });
    },
    onSuccess: onSaved,
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (valid) save.mutate({ day, weight_kg: value });
  };
  return (
    <Modal title={editing.old ? t('weight.edit') : t('weight.add')} onClose={onClose}>
      <form className="stack" onSubmit={submit}>
        <label className="field">
          <b>{t('weight.kg')}</b>
          <input
            inputMode="decimal"
            autoComplete="off"
            // The dialog opens to type the weight.
            autoFocus
            value={weight}
            onChange={(e) => setWeight(e.target.value)}
          />
        </label>
        <label className="field">
          <b>{t('weight.date')}</b>
          <input type="date" max={today} required value={day} onChange={(e) => setDay(e.target.value)} />
        </label>
        {!valid && weight.trim() !== '' && <p className="note">{t('weight.invalid')}</p>}
        {save.isError && (
          <p className="note" role="alert">
            {t('common.error')}
          </p>
        )}
        <div className="actions end">
          <button type="button" onClick={onClose}>
            {t('common.cancel')}
          </button>
          <button type="submit" className="primary" disabled={!valid || save.isPending}>
            {t('weight.save')}
          </button>
        </div>
      </form>
    </Modal>
  );
}
