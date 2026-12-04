import { formatActivityDate } from '@zankup/core';

import { locale } from './i18n';

/** A feed row's date: the weekday, the day and the time ("Wed 2 · 18:15"); the month is its heading's. */
export function dayAndTime(start: string): string {
  const date = new Date(start.replace(' ', 'T'));
  const tag = locale === 'en' ? 'en-GB' : locale;
  const day = new Intl.DateTimeFormat(tag, { weekday: 'short', day: 'numeric' }).format(date);
  const time = new Intl.DateTimeFormat(tag, { hour: '2-digit', minute: '2-digit' }).format(date);
  return `${day.replace(',', '')} · ${time}`;
}

/** A search result's date: the weekday, the day and the month ("Wed 2 Dec"). */
export const dayAndMonth = (start: string): string => formatActivityDate(start, locale).split(' · ')[0] ?? '';
