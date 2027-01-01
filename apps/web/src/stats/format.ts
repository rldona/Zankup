import { formatDuration, formatters, type EstimateOut, type MessageKey } from '@zankup/core';

import { locale, t } from '../i18n';

type Format = ReturnType<typeof formatters>;

export const ESTIMATE_ORDER = ['ftp', 'critical_speed', 'vdot', 'lthr', 'hr_max'] as const;
export const RACES = ['race_5k', 'race_10k', 'race_half_marathon', 'race_marathon'] as const;

export const day = (iso: string) =>
  new Date(`${iso}T12:00:00`).toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric' });

export function estimateValue(kind: string, value: number, format: Format): string {
  if (kind === 'ftp') return `${Math.round(value)} W`;
  if (kind === 'critical_speed') return format.pace(value);
  if (kind === 'lthr' || kind === 'hr_max') return `${Math.round(value)} bpm`;
  if (kind === 'vdot') return value.toFixed(1);
  if (kind.startsWith('race_')) return formatDuration(value);
  return value.toFixed(1);
}

const EFFORT_KEYS: Record<string, MessageKey> = {
  '400m': 'effort.400m',
  half_mile: 'effort.half_mile',
  '1k': 'effort.1k',
  '1mile': 'effort.1mile',
  '2mile': 'effort.2mile',
  '5k': 'effort.5k',
  '10k': 'effort.10k',
  '15k': 'effort.15k',
  '20k': 'effort.20k',
  '10mile': 'effort.10mile',
  half_marathon: 'effort.half_marathon',
  marathon: 'effort.marathon',
};

export const effortName = (key: string) => (EFFORT_KEYS[key] ? t(EFFORT_KEYS[key] as MessageKey) : key);

/** The method an estimate was made with, in words: "riegel:10" → "Riegel's formula from your best 10 km". */
export function methodText(method: string): string {
  const [key = '', km = ''] = method.split(':');
  const id = `method.${key}`;
  const text = t(id as MessageKey, { km: km ? Number(km).toLocaleString(locale) : '' });
  return text === id ? method : text;
}

/** Higher is better for these; for race times lower is; the heart rates are neither. */
const HIGHER_BETTER = new Set(['ftp', 'critical_speed', 'vdot']);
const MINUS = '\u2212';
const DAY_MS = 86_400_000;

export type Change = { text: string; tone: 'good' | 'bad' | null };

/**
 * How much an estimate moved in the last three months (or since its first value, when it is younger),
 * in its own unit, and whether that is good news: +6 W, −0:08 /km, −1:12.
 */
export function changeOf(e: EstimateOut, format: Format): Change | null {
  const history = e.history ?? [];
  if (history.length < 2) return null;
  const cutoff = new Date(Date.now() - 90 * DAY_MS).toISOString().slice(0, 10);
  const older = history.filter((h) => h.day <= cutoff).at(-1);
  const before = older ?? history[0];
  if (!before) return null;
  const since = older ? null : before.day;
  let diff = e.value - before.value;
  let text: string;
  if (e.kind === 'critical_speed') {
    const metres = format.unit === 'km' ? 1000 : 1609.344;
    diff = metres / e.value - metres / before.value; // seconds per km (or mile): negative is faster
    text = `${formatDuration(Math.abs(diff))} /${format.unit}`;
  } else if (e.kind.startsWith('race_')) text = formatDuration(Math.abs(diff));
  else if (e.kind === 'vdot') text = Math.abs(diff).toFixed(1);
  else if (e.kind === 'ftp') text = `${Math.round(Math.abs(diff))} W`;
  else text = `${Math.round(Math.abs(diff))} bpm`;
  const still = e.kind === 'vdot' ? Math.abs(diff) < 0.05 : Math.abs(diff) < 0.5;
  if (still) return { text: t('estimate.unchanged'), tone: null };
  const delta = `${diff > 0 ? '+' : MINUS}${text}`;
  const better =
    e.kind === 'critical_speed' || e.kind.startsWith('race_')
      ? diff < 0
      : HIGHER_BETTER.has(e.kind)
        ? diff > 0
        : null;
  return {
    text: since ? t('estimate.since', { delta, date: day(since) }) : t('estimate.in3m', { delta }),
    tone: better === null ? null : better ? 'good' : 'bad',
  };
}
