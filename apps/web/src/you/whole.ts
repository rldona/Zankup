import { formatters } from '@zankup/core';
import { useMemo } from 'react';

import { locale } from '../i18n';
import { usePrefs } from '../prefs';

const METRES = { km: 1000, mi: 1609.344 } as const;

/** Distances of a whole year or a pair of shoes, where decimals say nothing: "4.319 km". */
export function useWhole() {
  const prefs = usePrefs();
  return useMemo(() => {
    const { unit } = formatters(prefs);
    return (metres: number) =>
      `${Math.round(metres / METRES[unit]).toLocaleString(locale, {
        useGrouping: 'always',
      } as Intl.NumberFormatOptions)} ${unit}`;
  }, [prefs]);
}
