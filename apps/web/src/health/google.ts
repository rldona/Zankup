import type { MessageKey } from '@zankup/core';

/** How connecting Google Health went, as its callback says in `?health=`. */
export const GOOGLE_RESULTS: Record<string, { text: MessageKey; ok: boolean }> = {
  connected: { text: 'health.google.connected', ok: true },
  cancelled: { text: 'health.google.cancelled', ok: false },
  error: { text: 'health.google.error', ok: false },
};
