import { describe, it, expect } from 'vitest';
import { retryUntil } from '@/lib/retry';

describe('retryUntil', () => {
  it('returns at once when the first attempt works', async () => {
    let calls = 0;
    const r = await retryUntil(async () => { calls++; return 'ok'; }, { timeoutMs: 1000 });
    expect(r).toBe('ok'); expect(calls).toBe(1);
  });

  it('retries with growing delays (capped) until it works', async () => {
    let t = 0; const delays: number[] = []; let calls = 0; const errors: number[] = [];
    const r = await retryUntil(async () => { calls++; if (calls < 5) throw new Error('db down'); return calls; }, {
      timeoutMs: 600_000, delayMs: 2000, maxDelayMs: 5000,
      sleep: async (ms) => { delays.push(ms); t += ms; }, now: () => t, onError: (_e, n) => errors.push(n),
    });
    expect(r).toBe(5); expect(delays).toEqual([2000, 4000, 5000, 5000]); expect(errors).toEqual([1, 2, 3, 4]);
  });

  it('gives up with the last error when the time is over', async () => {
    let t = 0; let calls = 0;
    await expect(retryUntil(async () => { calls++; throw new Error('still down ' + calls); }, {
      timeoutMs: 10_000, delayMs: 2000, maxDelayMs: 4000, sleep: async (ms) => { t += ms; }, now: () => t,
    })).rejects.toThrow(/still down/);
    expect(calls).toBeGreaterThan(1); expect(t).toBeLessThanOrEqual(10_000);
  });
});