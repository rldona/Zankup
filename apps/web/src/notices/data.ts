import {
  eventShown,
  formatDuration,
  type EventOut,
  type formatters,
  type MaterialIcon,
  type MessageKey,
} from '@zankup/core';

import { locale, t } from '../i18n';
import { effortName, estimateValue } from '../stats/format';

type Format = ReturnType<typeof formatters>;

/** What the engine notices (OS-319): a new record, an estimate going up, a risky jump in load. */
export const KINDS = ['record', 'estimate_up', 'ramp'] as const;
export type Kind = (typeof KINDS)[number];

export const ICONS: Record<Kind, MaterialIcon> = {
  record: 'trophy',
  estimate_up: 'trending_up',
  ramp: 'warning',
};

export type Figure = {
  name: string;
  value: string;
  /** What it was before, when known. */
  before: string | null;
  /** How much a record improved: "17 s". */
  gain: string | null;
};

/** One notice: an event, or all the records of one activity. */
export type Notice = {
  id: number;
  kind: Kind;
  at: Date;
  title: string;
  figures: Figure[];
  activity: number | null;
};

const decimals = (value: number) =>
  value.toLocaleString(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 });

const estimate = (kind: string, value: number, format: Format) =>
  kind === 'vdot' ? decimals(value) : estimateValue(kind, value, format);

const isKind = (kind: string): kind is Kind => (KINDS as readonly string[]).includes(kind);

/** The events (newest first) as notices: the records of one activity go together. */
export function noticesOf(events: EventOut[], format: Format): Notice[] {
  const shown = events.filter((e) => isKind(e.kind) && eventShown(e, format.unit));
  const records = shown.filter((e) => e.kind === 'record');
  const out: Notice[] = [];
  const byActivity = new Map<number, Notice>();
  for (const e of shown) {
    const p = e.payload;
    const notice: Notice = {
      id: e.id,
      kind: e.kind as Kind,
      at: new Date(e.created_at),
      title: '',
      figures: [],
      activity: typeof p.activity_id === 'number' ? p.activity_id : null,
    };
    if (e.kind === 'record') {
      const seconds = Number(p.time_s);
      // The record it beat: the closest slower time at that distance noticed before.
      const beaten = records
        .filter((r) => r.payload.distance_key === p.distance_key && r.created_at < e.created_at)
        .map((r) => Number(r.payload.time_s))
        .filter((s) => s > seconds);
      const before = beaten.length ? Math.min(...beaten) : null;
      const less = before === null ? 0 : Math.round(before) - Math.round(seconds);
      const figure: Figure = {
        name: effortName(String(p.distance_key)),
        value: formatDuration(seconds),
        before: before === null ? null : formatDuration(before),
        gain: less <= 0 ? null : less < 60 ? `${less} s` : formatDuration(less),
      };
      const together = notice.activity === null ? undefined : byActivity.get(notice.activity);
      if (together) {
        together.figures.push(figure);
        continue;
      }
      notice.figures.push(figure);
      if (notice.activity !== null) byActivity.set(notice.activity, notice);
    } else if (e.kind === 'estimate_up') {
      const kind = String(p.kind);
      const name = t(`estimate.${kind}` as MessageKey);
      notice.title = kind === 'critical_speed' ? t('notices.pace') : t('notices.up', { kind: name });
      notice.figures.push({
        name,
        value: estimate(kind, Number(p.value), format),
        before: typeof p.previous === 'number' ? estimate(kind, p.previous, format) : null,
        gain: null,
      });
    } else {
      const ramp = Number(p.ramp).toLocaleString(locale, { maximumFractionDigits: 1 });
      notice.title = t('notices.ramp', { ramp });
    }
    out.push(notice);
  }
  for (const n of out)
    if (n.kind === 'record')
      n.title =
        n.figures.length === 1
          ? t('notices.record', { distance: n.figures[0]?.name ?? '' })
          : t('notices.records', { count: n.figures.length });
  return out;
}
