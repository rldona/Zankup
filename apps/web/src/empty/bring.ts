import type { Welcome } from '@zankup/core';

/** Where to bring activities from: Import once Garmin is connected, else the Welcome's step with every way. */
export const bringFrom = (state: Welcome | undefined) =>
  state?.garmin ? '/settings/import' : '/welcome?step=activities';
