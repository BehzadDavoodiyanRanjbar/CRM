process.env.MAIL_AUTOFLUSH = '0';
process.env.SESSION_SECRET ??= 'test-secret-test-secret-test-secret-test-secret';
import { beforeAll, describe, expect, it } from 'vitest';
import { makeWorld, type World } from './helpers/world';
import * as fin from '@/lib/dal/finance';
import { DalError } from '@/lib/dal/core';

let w: World;
const code = async (fn: () => unknown) => { try { await fn(); } catch (e) { return e instanceof DalError ? e.code : 'OTHER:' + String(e); } return 'OK'; };
beforeAll(async () => { w = await makeWorld(); });

describe('finance', () => {
  it('parses rial amounts with Persian digits and separators, rejects junk', async () => {
    expect(fin.parseRial('۱۵۰,۰۰۰,۰۰۰', 'x')).toBe(150_000_000);
    expect(fin.parseRial('', 'x', true)).toBeNull();
    expect(() => fin.parseRial('12.5', 'x')).toThrow(); expect(() => fin.parseRial('0', 'x')).toThrow(); expect(() => fin.parseRial('abc', 'x')).toThrow();
  });
  it('fee, payments and balance add up; summary reflects them', async () => {
    const { manager, projectId } = w.a;
    await fin.setProjectFee(manager, projectId, '100000000');
    await fin.addPayment(manager, projectId, { amount: '30000000', date: '1405/01/10', method: 'حواله' });
    await fin.addPayment(manager, projectId, { amount: '۲۰٬۰۰۰٬۰۰۰', date: '1405/02/05' });
    const f = await fin.projectFinance(manager, projectId);
    expect(f.fee).toBe(100_000_000); expect(f.received).toBe(50_000_000); expect(f.balance).toBe(50_000_000); expect(f.payments[0].paidDate).toBe('1405/02/05');
    const s = await fin.financeSummary(manager);
    expect(s.contracted).toBeGreaterThanOrEqual(100_000_000); expect(s.receivable).toBeGreaterThanOrEqual(50_000_000);
    expect(s.debtors.some((d) => d.balance >= 50_000_000)).toBe(true);
    await fin.deletePayment(manager, f.payments[0].id);
    expect((await fin.projectFinance(manager, projectId)).received).toBe(30_000_000);
  });
  it('rejects bad dates and is manager-only; other firm cannot touch the project', async () => {
    const { manager, sup: supervisor, staff, projectId } = w.a;
    expect(await code(async () => await fin.addPayment(manager, projectId, { amount: '1000', date: '1405/13/40' }))).toBe('INVALID');
    for (const c of [supervisor, staff]) {
      expect(await code(async () => await fin.projectFinance(c, projectId))).toBe('FORBIDDEN');
      expect(await code(async () => await fin.addPayment(c, projectId, { amount: '1000', date: '1405/01/01' }))).toBe('FORBIDDEN');
      expect(await code(async () => await fin.financeSummary(c))).toBe('FORBIDDEN');
    }
    expect(await code(async () => await fin.setProjectFee(w.b.manager, projectId, '5'))).toBe('NOT_FOUND');
  });
});
