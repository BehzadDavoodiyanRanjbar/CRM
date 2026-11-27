import { describe, it, expect } from 'vitest';
import { clearLoginFails, loginBlockedMs, recordLoginFail } from '@/lib/ratelimit';
describe('login throttling', () => {
  it('locks after 5 failures for 15 minutes, per key, and unlocks after the window or on success', async () => {
    const t0 = 1_000_000;
    for (let i = 0; i < 4; i++) recordLoginFail('u|1', t0);
    expect(loginBlockedMs('u|1', t0)).toBe(0);
    recordLoginFail('u|1', t0);
    expect(loginBlockedMs('u|1', t0 + 1000)).toBeGreaterThan(0);
    expect(loginBlockedMs('other|1', t0)).toBe(0);
    expect(loginBlockedMs('u|1', t0 + 16 * 60 * 1000)).toBe(0);
    for (let i = 0; i < 5; i++) recordLoginFail('v|1', t0);
    clearLoginFails('v|1'); expect(loginBlockedMs('v|1', t0)).toBe(0);
  });
});
