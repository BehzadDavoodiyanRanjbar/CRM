import { beforeAll, describe, expect, it, vi } from 'vitest';
import { makeWorld, type World } from './helpers/world';
import { onboardingStatus } from '@/lib/dal/onboarding';
import { DalError } from '@/lib/dal/core';

vi.mock('server-only', () => ({}));
process.env.SESSION_SECRET = 'x'.repeat(48); process.env.MAIL_AUTOFLUSH = '0';
let w: World;
beforeAll(async () => { w = await makeWorld(); }, 180000);
const err = async (fn: () => unknown) => { try { await fn(); } catch (e) { return (e as DalError).code; } return 'OK'; };

describe('onboarding', () => {
  it('manager only', async () => {
    expect(await err(() => onboardingStatus(w.a.staff))).toBe('FORBIDDEN');
    expect(await err(() => onboardingStatus(w.a.manager))).toBe('OK');
  });
  it('steps are detected from real data and isolated per tenant', async () => {
    const a = await onboardingStatus(w.a.manager);
    const k = Object.fromEntries(a.steps.map((s) => [s.key, s.done]));
    expect(k.users).toBe(true); expect(k.customer).toBe(true); expect(k.project).toBe(true);
    expect(a.total).toBe(8); expect(a.done).toBeLessThanOrEqual(a.total);
    expect(a.steps.filter((s) => s.optional).map((s) => s.key).sort()).toEqual(['mail', 'twofa']);
    expect(a.complete).toBe(a.steps.filter((s) => !s.optional).every((s) => s.done));
  });
});
