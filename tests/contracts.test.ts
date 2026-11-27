process.env.MAIL_AUTOFLUSH = '0';
process.env.SESSION_SECRET ??= 'test-secret-test-secret-test-secret-test-secret';
process.env.UPLOAD_DIR = '.tmp-uploads-contracts';
import { beforeAll, describe, expect, it } from 'vitest';
import { rmSync } from 'node:fs';
import { makeWorld, type World } from './helpers/world';
import * as ctr from '@/lib/dal/contracts';
import * as fin from '@/lib/dal/finance';
import * as crm from '@/lib/dal/crm';
import { DalError } from '@/lib/dal/core';

let w: World;
const code = async (fn: () => unknown) => { try { await fn(); } catch (e) { return e instanceof DalError ? e.code : 'OTHER:' + String(e); } return 'OK'; };
beforeAll(async () => { w = await makeWorld(); });
process.on('exit', () => { try { rmSync('.tmp-uploads-contracts', { recursive: true, force: true }); } catch { /* ignore */ } });

describe('contracts', () => {
  it('computes days left to the end date', async () => {
    expect(ctr.daysLeft('1405/09/01', '1405/08/16')).toBe(15); expect(ctr.daysLeft('1405/08/10', '1405/08/16')).toBe(-6); expect(ctr.daysLeft(null, '1405/08/16')).toBeNull();
  });
  const base = (customerId: string, projectId: string | null, extra: object = {}) => ({ customerId, projectId, title: 'حسابرسی ۱۴۰۴', startDate: '۱۴۰۵/۰۱/۰۱', endDate: '1405/12/29', amount: '۲۰۰٬۰۰۰٬۰۰۰', ...extra });
  it('creates with file, lists, validates, and feeds the project fee', async () => {
    const { manager, projectId } = w.a;
    const proj = (await crm.listProjects(manager)).find((p) => p.id === projectId)!;
    const id = await ctr.createContract(manager, base(proj.customerId, projectId), { name: 'قرارداد.pdf', bytes: Buffer.from('x') });
    const c = await ctr.getContract(manager, id);
    expect(c.number).toMatch(/^ق-\d{4}-001$/); expect(c.amount).toBe(200_000_000); expect(c.startDate).toBe('1405/01/01'); expect(c.fileName).toBe('قرارداد.pdf');
    expect((await ctr.getContractFile(manager, id)).name).toBe('قرارداد.pdf');
    expect((await fin.projectFinance(manager, projectId)).fee).toBe(200_000_000);
    expect((await fin.projectFinance(manager, projectId)).feeFromContracts).toBe(true);
    await ctr.updateContract(manager, id, base(proj.customerId, projectId, { status: 'CANCELLED' }));
    expect((await fin.projectFinance(manager, projectId)).feeFromContracts).toBe(false);
    expect(await code(async () => await ctr.createContract(manager, base(proj.customerId, null, { endDate: '1404/01/01' })))).toBe('INVALID'); // پایان قبل از شروع
    expect(await code(async () => await ctr.createContract(manager, base(proj.customerId, null, { startDate: 'x' })))).toBe('INVALID');
    await ctr.deleteContract(manager, id);
    expect(await code(async () => await ctr.getContract(manager, id))).toBe('NOT_FOUND');
  });
  it('is manager-only and tenant-isolated', async () => {
    const { manager, sup, staff, projectId } = w.a;
    const cust = (await crm.listProjects(manager)).find((p) => p.id === projectId)!.customerId;
    for (const c of [sup, staff]) { expect(await code(async () => await ctr.listContracts(c))).toBe('FORBIDDEN'); expect(await code(async () => await ctr.createContract(c, base(cust, null, {})))).toBe('FORBIDDEN'); }
    const id = await ctr.createContract(manager, base(cust, null, {}));
    expect((await ctr.getContract(manager, id)).number).toMatch(/-002$/); // پیاپی؛ شماره‌ی قرارداد حذف‌شده دوباره استفاده نمی‌شود
    expect(await code(async () => await ctr.getContract(w.b.manager, id))).toBe('NOT_FOUND');
    expect(await code(async () => await ctr.createContract(w.b.manager, base(cust, null, {})))).toBe('NOT_FOUND'); // مشتری متعلق به موسسه‌ی دیگر
  });
});
