import type { GearOut } from '@zankup/core';

import { t } from '../i18n';

/** "Brand Model", without the brand twice when the model already starts with it. */
export function gearModel(g: GearOut): string {
  const brand = g.brand ?? '';
  const model = g.model ?? '';
  return model.toLowerCase().startsWith(brand.toLowerCase()) ? model : `${brand} ${model}`.trim();
}

/** What is left to its limit, or that it is past it; `whole` writes the distances. */
export function gearLeft(g: GearOut, whole: (metres: number) => string): string {
  if (!g.limit_m) return t('you.gearNoLimit', { count: g.activities });
  if (g.over_limit) return t('you.gearOver', { limit: whole(g.limit_m) });
  return t('you.gearLeft', { left: whole(Math.max(0, g.limit_m - g.distance_m)) });
}
