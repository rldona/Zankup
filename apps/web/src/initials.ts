import type { Me } from '@zankup/core';

/** The letters of an avatar without a photo: "Ada Runner" → "AR", or the start of the e-mail. */
export function initials(me: Me): string {
  const name = me.display_name ?? me.email;
  return name
    .split(/[\s@.]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join('');
}
