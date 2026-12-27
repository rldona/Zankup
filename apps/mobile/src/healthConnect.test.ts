import { beforeEach, describe, expect, it, vi } from 'vitest';

const kept = vi.hoisted(() => new Map<string, string>());
vi.mock('./storage', () => ({
  readSync: (key: string) => kept.get(key) ?? null,
  storage: {
    setItem: async (key: string, value: string) => void kept.set(key, value),
    removeItem: async (key: string) => void kept.delete(key),
  },
}));
vi.mock('react-native-health-connect', () => ({
  SdkAvailabilityStatus: { SDK_AVAILABLE: 3 },
  getSdkStatus: async () => 3,
  initialize: async () => true,
  getGrantedPermissions: async () => [{ accessType: 'read', recordType: 'SleepSession' }],
  readRecords: async () => ({ records: [] }),
}));

import type { ApiClient } from '@zankup/core';
import { forgetHealthConnect, lastRead, readAndSend } from './healthConnect';

const client = (post = vi.fn(async () => ({}))) => ({ api: { POST: post } as unknown as ApiClient, post });

describe('Health Connect with several people on one phone (OS-807)', () => {
  beforeEach(() => kept.clear());

  it('reads by itself only for an account that asked for it', async () => {
    const first = client();
    expect(await readAndSend(first.api)).toBeNull();
    expect(first.post).not.toHaveBeenCalled(); // allowed on the phone, but not by this person
    expect(await readAndSend(first.api, true)).toEqual({ nights: 0, days: 0 });
    expect(lastRead()).not.toBeNull();

    await forgetHealthConnect();
    const second = client();
    expect(await readAndSend(second.api)).toBeNull();
    expect(second.post).not.toHaveBeenCalled();
  });

  it('signing out during a read leaves nothing for the next person', async () => {
    const { api } = client(
      vi.fn(async () => {
        await forgetHealthConnect();
        return {};
      }),
    );
    await readAndSend(api, true);
    expect(lastRead()).toBeNull();
  });
});
