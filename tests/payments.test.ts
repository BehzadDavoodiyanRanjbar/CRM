process.env.MAIL_AUTOFLUSH = '0';
process.env.SESSION_SECRET ??= 'test-secret-test-secret-test-secret-test-secret';
import { beforeAll, describe, expect, it } from 'vitest';
import { makeWorld, type World } from './helpers/world';
import { updateCustomer } from '@/lib/dal/crm';
import * as inv from '@/lib/dal/invoices';
import { paymentsFromForm, paymentsToForm } from '@/lib/invoice/payments';
import { buildInvoiceJson, fullInvoice } from '@/lib/invoice/json';
import { validateInvoice } from '@/lib/invoice/validate';
import type { InvoiceInput } from '@/lib/invoice/types';

let w: World;
beforeAll(async () => {
  w = await makeWorld();
  await inv.saveTaxSettings(w.a.manager, { economicCode: '12345678901', taxMemoryId: 'abc123', env: 'sandbox', defaultVat: '10', defaultSstid: '2720000000000' });
  await updateCustomer(w.a.manager, w.a.customerId, { name: 'شرکت نمونه', economicCode: '10320000000', personType: 2 });
});

const seller = { economicCode: '12345678901', taxMemoryId: 'ABC123' };
const base = (over: Partial<InvoiceInput> = {}): InvoiceInput => ({ inty: 1, inp: 1, ins: 1, serialNo: 1, dateGregorian: '2024-04-08', timeHM: '10:00', setm: 1, items: [{ sstid: '2720000000000', sstt: 'خدمت', am: 1, fee: 1000000, vra: 10 }], ...over });
const pay = (over = {}) => ({ iinn: '123456', acn: '987654321', trmn: '12345678', trn: '55501', pcn: '603799******1234', pid: '', pmt: 1, pv: 1100000, dateGregorian: '2024-04-08', timeHM: '10:05', ...over });
const errs = (i: InvoiceInput) => validateInvoice(i, { seller, todayGregorian: '2024-04-09' }).filter((x) => x.level === 'error' && x.field === 'payments').map((x) => x.message);

describe('payments section', () => {
  it('editor rows <-> stored rows round trip (Persian digits, jalali date, empty rows dropped)', () => {
    const rows = paymentsFromForm([{ iinn: '۱۲۳۴۵۶', pv: '۱,۱۰۰,۰۰۰', pmt: '۱', dateJalali: '1403/01/20', timeHM: '10:05' }, { iinn: '', pv: '', pmt: '' }]);
    expect(rows).toHaveLength(1); expect(rows[0]).toMatchObject({ iinn: '123456', pv: 1100000, pmt: 1, dateGregorian: '2024-04-08', timeHM: '10:05' });
    expect(paymentsToForm(rows)[0]).toMatchObject({ iinn: '123456', pv: '1100000', pmt: '1', dateJalali: '1403/01/20' });
  });
  it('JSON: payments are built with pdt epoch ms, empty fields dropped; none for cancellations; default empty', () => {
    const b = buildInvoiceJson(base({ payments: [pay()] }), { seller }); const f = fullInvoice(b);
    expect(f.payments).toHaveLength(1); const p = f.payments[0] as Record<string, unknown>;
    expect(p.pv).toBe(1100000); expect(p.pmt).toBe(1); expect(typeof p.pdt).toBe('number'); expect(p.iinn).toBe('123456'); expect(p.pid).toBeNull(); expect(Object.keys(p)).toContain('vatpid');
    expect(fullInvoice(buildInvoiceJson(base(), { seller })).payments).toEqual([]);
    expect(buildInvoiceJson(base({ ins: 3, payments: [pay()] }), { seller }).payments).toEqual([]);
  });
  it('validation', () => {
    expect(errs(base({ payments: [pay()] }))).toEqual([]);
    expect(errs(base({ payments: [pay({ pv: 0 })] })).length).toBe(1);
    expect(errs(base({ payments: [pay({ pv: 10.5 })] })).length).toBe(1);
    expect(errs(base({ payments: [pay({ pmt: NaN })] })).length).toBe(1);
    expect(errs(base({ payments: [pay({ trmn: '12ab' })] })).length).toBe(1);
    expect(errs(base({ payments: [pay({ dateGregorian: '' })] })).length).toBe(1);
    expect(errs(base({ payments: [pay({ pv: 1100001 })] })).length).toBe(1); // بیش از مبلغ کل (۱۱۰۰۰۰۰)
    expect(errs(base({ payments: [pay({ pv: 600000 }), pay({ pv: 500000, trn: '2' })] }))).toEqual([]);
    const w2 = validateInvoice(base({ payments: [pay({ pcn: '1234' })] }), { seller, todayGregorian: '2024-04-09' }).filter((x) => x.level === 'warning' && x.field === 'payments');
    expect(w2.length).toBe(1);
  });
  it('DAL: saved with the invoice, read back, shown in the final JSON; editing replaces; removing clears', async () => {
    const rows = [{ iinn: '123456', trmn: '12345678', trn: '55501', pmt: '1', pv: '1100000', dateJalali: '1403/01/20', timeHM: '10:05' }];
    const r = await inv.createInvoice(w.a.manager, { customerId: w.a.customerId, dateJalali: '1403/01/20', timeHM: '10:00', inty: 1, inp: 1, ins: 1, setm: 1, items: [{ sstid: '2720000000000', sstt: 'خدمت', am: 1, fee: 1000000, vra: 10 }], payments: rows });
    const g = await inv.getInvoice(w.a.manager, r.id);
    expect(g.issues.filter((x) => x.level === 'error')).toEqual([]);
    expect(g.json!.payments).toHaveLength(1); expect((g.json!.payments[0] as Record<string, unknown>).pv).toBe(1100000);
    expect(paymentsToForm(g.extra.payments)[0].dateJalali).toBe('1403/01/20');
    await inv.updateInvoice(w.a.manager, r.id, { customerId: w.a.customerId, dateJalali: '1403/01/20', timeHM: '10:00', inty: 1, inp: 1, ins: 1, setm: 1, items: [{ sstid: '2720000000000', sstt: 'خدمت', am: 1, fee: 1000000, vra: 10 }], payments: [] });
    const g2 = await inv.getInvoice(w.a.manager, r.id); expect(g2.json!.payments).toEqual([]); expect(g2.extra.payments).toBeUndefined();
    // پرداخت نامعتبر → خطا و پیش‌نویس
    const bad = await inv.createInvoice(w.a.manager, { customerId: w.a.customerId, dateJalali: '1403/01/20', timeHM: '10:00', inty: 1, inp: 1, ins: 1, setm: 1, items: [{ sstid: '2720000000000', sstt: 'خدمت', am: 1, fee: 1000000, vra: 10 }], payments: [{ pv: '0', pmt: '1', dateJalali: '1403/01/20' }] });
    expect((await inv.getInvoice(w.a.manager, bad.id)).invoice.sendStatus).toBe('DRAFT');
  });
});
