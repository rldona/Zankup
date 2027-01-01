import type { HealthDay, HealthSourceName } from '@zankup/core';

import { locale, t } from '../i18n';

export const sourceName = (source: HealthSourceName) => t(`health.source.${source}`);

type Sourced = Pick<NonNullable<HealthDay['hrv']>, 'source' | 'others'>;

/** Which source a figure is from, and those that recorded it too (OS-605). */
export const sourcesOf = ({ source, others }: Sourced) =>
  others.length
    ? t('health.fromAlso', { source: sourceName(source), others: others.map(sourceName).join(', ') })
    : t('health.from', { source: sourceName(source) });

/** 12 November. */
export const longDay = (day: string) =>
  new Date(`${day}T12:00:00`).toLocaleDateString(locale, { day: 'numeric', month: 'long' });
