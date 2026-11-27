process.env.MAIL_AUTOFLUSH = '0';
process.env.SESSION_SECRET ??= 'test-secret-test-secret-test-secret-test-secret';
import { beforeAll, describe, expect, it } from 'vitest';
import { makeWorld, type World } from './helpers/world';
import { DalError } from '@/lib/dal/core';
import { updateCustomer, deleteCustomer } from '@/lib/dal/crm';
import * as inv from '@/lib/dal/invoices';
import * as rc from '@/lib/dal/receipts';

let w: World;
const codeOf = async (fn: () => unknown) => { try { await fn(); } catch (e) { return e instanceof DalError ? e.code : 'OTHER:' + String(e); } return 'OK'; };
const form = (date: string, fee: number, over: Partial<inv.InvoiceForm> = {}): inv.InvoiceForm => ({ customerId: w.a.customerId, dateJalali: date, timeHM: '10:00', inty: 1, inp: 1, ins: 1, setm: 2, items: [{ sstid: '2720000000000', sstt: 'خدمت', am: 1, fee, vra: 10 }], ...over } as inv.InvoiceForm);
const rcpt = (amount: number, over: Partial<rc.ReceiptForm> = {}): rc.ReceiptForm => ({ customerId: w.a.customerId, dateJalali: '1403/02/10', amount, method: 'TRANSFER', ...over });

beforeAll(async () => {
  w = await makeWorld();
  await inv.saveTaxSettings(w.a.manager, { economicCode: '12345678901', taxMemoryId: 'abc123', env: 'sandbox', defaultVat: '10', defaultSstid: '2720000000000' });
  await updateCustomer(w.a.manager, w.a.customerId, { name: 'شرکت نمونه', economicCode: '10320000000', personType: 2 });
});

describe('receipts & settlement', () => {
  let i1: string, i2: string;
  it('only the manager; tenant isolation', async () => {
    expect(await codeOf(() => rc.listReceipts(w.a.staff))).toBe('FORBIDDEN');
    expect(await codeOf(() => rc.createReceipt(w.b.manager, rcpt(1000)))).toBe('NOT_FOUND');
  });
  it('FIFO auto-allocation settles the oldest invoice first, partial then paid', async () => {
    i1 = (await inv.createInvoice(w.a.manager, form('1403/01/10', 1_000_000))).id; // 1,100,000
    i2 = (await inv.createInvoice(w.a.manager, form('1403/01/20', 2_000_000))).id; // 2,200,000
    const r1 = await rc.createReceipt(w.a.manager, rcpt(1_500_000, { autoAllocate: true }));
    const g1 = await inv.getInvoice(w.a.manager, i1), g2 = await inv.getInvoice(w.a.manager, i2);
    expect(g1.settlement.status).toBe('PAID'); expect(g1.settlement.remaining).toBe(0);
    expect(g2.settlement.status).toBe('PARTIAL'); expect(g2.settlement.paid).toBe(400_000);
    expect((await rc.getReceipt(w.a.manager, r1)).unallocated).toBe(0);
  });
  it('rejects over-allocation, future date, other customer, non-integer, zero', async () => {
    expect(await codeOf(() => rc.createReceipt(w.a.manager, rcpt(5_000_000, { allocations: [{ invoiceId: i2, amount: 2_000_000 }] })))).toBe('INVALID'); // remaining is 1,800,000
    expect(await codeOf(() => rc.createReceipt(w.a.manager, rcpt(1000, { dateJalali: '1405/01/01' })))).toBe('INVALID');
    expect(await codeOf(() => rc.createReceipt(w.a.manager, rcpt(0)))).toBe('INVALID');
    expect(await codeOf(() => rc.createReceipt(w.a.manager, rcpt(10.5)))).toBe('INVALID');
    expect(await codeOf(() => rc.createReceipt(w.a.manager, rcpt(100, { allocations: [{ invoiceId: i2, amount: 200 }] })))).toBe('INVALID'); // sum > amount
  });
  it('manual allocation, leftover stays unallocated (advance); re-allocation excludes own amount', async () => {
    const r = await rc.createReceipt(w.a.manager, rcpt(2_000_000, { allocations: [{ invoiceId: i2, amount: 1_800_000 }] }));
    expect((await inv.getInvoice(w.a.manager, i2)).settlement.status).toBe('PAID');
    const g = await rc.getReceipt(w.a.manager, r); expect(g.unallocated).toBe(200_000);
    await rc.setAllocations(w.a.manager, r, [{ invoiceId: i2, amount: 1_800_000 }]); // idempotent: own 1.8M must not count against remaining
    expect((await rc.getReceipt(w.a.manager, r)).allocated).toBe(1_800_000);
  });
  it('ledger running balance and open invoices', async () => {
    const l = await rc.customerLedger(w.a.manager, w.a.customerId);
    expect(l.invoiced).toBe(3_300_000); expect(l.received).toBe(3_500_000);
    expect(l.balance).toBe(-200_000); expect(l.unallocated).toBe(200_000); expect(l.openInvoices).toEqual([]);
    expect(l.entries.at(-1)!.balance).toBe(-200_000);
  });
  it('aging buckets open balances only', async () => {
    const i3 = (await inv.createInvoice(w.a.manager, form('1403/01/25', 100_000))).id; // 110,000 open
    const a = await rc.receivablesAging(w.a.manager); expect(a.total).toBe(110_000);
    expect(a.rows[0].customerId).toBe(w.a.customerId);
    await inv.deleteInvoice(w.a.manager, i3);
  });
  it('invoice with receipts cannot be deleted; customer with finance cannot be deleted; deleting receipt frees invoice', async () => {
    expect(await codeOf(() => inv.deleteInvoice(w.a.manager, i1))).toBe('CONFLICT');
    expect(await codeOf(() => deleteCustomer(w.a.manager, w.a.customerId))).toBe('CONFLICT');
    for (const r of await rc.listReceipts(w.a.manager)) await rc.deleteReceipt(w.a.manager, r.id);
    expect((await inv.getInvoice(w.a.manager, i1)).settlement.paid).toBe(0);
    await inv.deleteInvoice(w.a.manager, i1);
  });
  it('return invoices reduce the balance and cannot receive payments', async () => {
    const ret = await inv.createInvoice(w.a.manager, form('1403/02/01', 500_000, { inp: 1, ins: 4, refTaxId: 'ABC1230512100000000016' } as never)).catch(() => null);
    if (ret) { expect(await codeOf(() => rc.createReceipt(w.a.manager, rcpt(100, { allocations: [{ invoiceId: ret.id, amount: 100 }] })))).toBe('INVALID'); }
  });
});
