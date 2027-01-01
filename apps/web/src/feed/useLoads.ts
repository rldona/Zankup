import { calendarQuery } from '@zankup/core';
import { useQueries } from '@tanstack/react-query';

import { api } from '../api';

const nextMonth = (month: string) => {
  const [year = 1970, index = 1] = month.split('-').map(Number);
  return index === 12 ? `${year + 1}-01` : `${year}-${String(index + 1).padStart(2, '0')}`;
};

/**
 * Each listed activity's effort, by id. The list itself does not carry it: the training calendar does,
 * so it is asked for month by month as the list grows. The list never waits for it.
 */
export function useLoads(months: string[]): Map<number, number> {
  return useQueries({
    queries: months.map((month) => calendarQuery(api, { from: `${month}-01`, to: `${nextMonth(month)}-01` })),
    combine,
  });
}

// Outside the hook so that its result is only built again when a month arrives.
function combine(results: { data?: { activities: { id: number; load: number | null }[] }[] | undefined }[]) {
  const loads = new Map<number, number>();
  for (const { data } of results)
    for (const day of data ?? []) for (const a of day.activities) if (a.load != null) loads.set(a.id, a.load);
  return loads;
}
