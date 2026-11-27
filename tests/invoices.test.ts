process.env.MAIL_AUTOFLUSH = '0';
process.env.SESSION_SECRET ??= 'test-secret-test-secret-test-secret-test-secret';
import { beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { makeWorld, type World } from './helpers/world';
import { schema } from '@/db';
import { DalError } from '@/lib/dal/core';
import { updateCustomer } from '@/lib/dal/crm';
import * as inv from '@/lib/dal/invoices';

let w: World;
const codeOf = async (fn: () => unknown) => { try { await fn(); } catch (e) { return e instanceof DalError ? e.code : 'OTHER:' + String(e); } return 'OK'; };
const form = (over: Partial<inv.InvoiceForm> = {}): inv.InvoiceForm => ({ customerId: w.a.customerId, dateJalali: '1403/01/20', timeHM: '10:00', inty: 1, inp: 1, ins: 1, setm: 1, items: [{ sstid: '2720000000000', sstt: 'خدمات حسابرسی', am: 1, fee: 1_000_000, vra: 10 }], ...over });

beforeAll(async () => {
  w = await makeWorld();
  await inv.saveTaxSettings(w.a.manager, { economicCode: '12345678901', taxMemoryId: 'abc123', env: 'sandbox', defaultVat: '10', defaultSstid: '2720000000000' });
  await updateCustomer(w.a.manager, w.a.customerId, { name: 'شرکت نمونه', economicCode: '10320000000', personType: 2 });
});

describe('invoices', () => {
  it('only the firm manager may use them; tenant data is isolated', async () => {
    expect(await codeOf(() => inv.listInvoices(w.a.staff))).toBe('FORBIDDEN');
    expect(await codeOf(() => inv.listInvoices(w.a.sup))).toBe('FORBIDDEN');
    const r = await inv.createInvoice(w.a.manager, form());
    expect(await codeOf(() => inv.getInvoice(w.b.manager, r.id))).toBe('NOT_FOUND');
    expect((await inv.listInvoices(w.b.manager)).length).toBe(0);
  });
  it('saves a valid invoice as READY with truncated totals and automatic serials', async () => {
    const a = await inv.createInvoice(w.a.manager, form({ items: [{ sstid: '2720000000000', sstt: 'خدمت', am: 3, fee: '333,333', dis: 100, vra: 10 }] }));
    expect(a.status).toBe('READY'); expect(a.issues.filter((x) => x.level === 'error')).toEqual([]);
    const g = await inv.getInvoice(w.a.manager, a.id);
    expect(Number(g.invoice.tprdis)).toBe(999_999); expect(Number(g.invoice.tvam)).toBe(99_989); expect(Number(g.invoice.tbill)).toBe(999_899 + 99_989);
    expect(g.taxNo).toHaveLength(22); expect(g.json?.header.inno).toBeTruthy();
    const b = await inv.createInvoice(w.a.manager, form());
    expect(Number((await inv.getInvoice(w.a.manager, b.id)).invoice.serialNo)).toBe(Number(g.invoice.serialNo) + 1);
  });
  it('invalid content stays a DRAFT with issues; duplicate serial is refused', async () => {
    const d = await inv.createInvoice(w.a.manager, form({ items: [{ sstid: '123', sstt: 'x', am: 1, fee: 5, vra: 10 }] }));
    expect(d.status).toBe('DRAFT'); expect(d.issues.some((x) => x.field === 'sstid')).toBe(true);
    const s = Number((await inv.getInvoice(w.a.manager, d.id)).invoice.serialNo);
    expect(await codeOf(() => inv.createInvoice(w.a.manager, form({ serialNo: s })))).toBe('CONFLICT');
    expect(await codeOf(() => inv.createInvoice(w.a.manager, form({ customerId: w.b.customerId })))).toBe('NOT_FOUND');
  });
  it('edit re-validates; locked invoices cannot be edited or deleted; corrections supersede the reference', async () => {
    const r = await inv.createInvoice(w.a.manager, form());
    const u = await inv.updateInvoice(w.a.manager, r.id, form({ items: [{ sstid: '2720000000000', sstt: 'خدمت', am: 2, fee: 1_000_000, vra: 10 }] }));
    expect(u.status).toBe('READY'); expect(Number((await inv.getInvoice(w.a.manager, r.id)).invoice.tbill)).toBe(2_200_000);
    await w.db.update(schema.invoices).set({ sendStatus: 'SENT' }).where(eq(schema.invoices.id, r.id));
    expect(await codeOf(() => inv.updateInvoice(w.a.manager, r.id, form()))).toBe('FORBIDDEN');
    expect(await codeOf(() => inv.deleteInvoice(w.a.manager, r.id))).toBe('FORBIDDEN');
    const cor = await inv.createInvoice(w.a.manager, form({ ins: 2, refInvoiceId: r.id, items: [{ sstid: '2720000000000', sstt: 'خدمت', am: 1, fee: 1_000_000, vra: 10 }] }));
    expect(cor.issues.filter((x) => x.level === 'error')).toEqual([]);
    expect((await inv.getInvoice(w.a.manager, r.id)).invoice.superseded).toBe(true);
    await inv.deleteInvoice(w.a.manager, cor.id);
    expect((await inv.getInvoice(w.a.manager, r.id)).invoice.superseded).toBe(false);
  });
  it('settings validation and product list', async () => {
    expect(await codeOf(() => inv.saveTaxSettings(w.a.manager, { taxMemoryId: 'ab' }))).toBe('INVALID');
    expect((await inv.getTaxSettings(w.a.manager)).hasPrivateKey).toBe(false);
    const id = await inv.saveProduct(w.a.manager, { sstid: '2720000000001', title: 'خدمات حسابداری', vatRate: 10 });
    expect(await codeOf(() => inv.saveProduct(w.a.manager, { sstid: '2720000000001', title: 'تکراری' }))).toBe('CONFLICT');
    expect(await codeOf(() => inv.saveProduct(w.a.manager, { sstid: '12', title: 'x' }))).toBe('INVALID');
    await inv.deleteProduct(w.a.manager, id); expect((await inv.listProducts(w.a.manager)).length).toBe(0);
  });
  it('measurement unit must be a numeric code (tax office rule), text is flagged, empty is fine', async () => {
    const bad = await inv.createInvoice(w.a.manager, form({ items: [{ sstid: '2720000000000', sstt: 'x', mu: 'ساعت', am: 1, fee: 1000, vra: 10 }] }));
    expect(bad.status).toBe('DRAFT'); expect(bad.issues.some((x) => x.field === 'mu')).toBe(true);
    const ok = await inv.createInvoice(w.a.manager, form({ items: [{ sstid: '2720000000000', sstt: 'x', mu: '1627', am: 1, fee: 1000, vra: 10 }] })); expect(ok.status).toBe('READY');
    expect(await codeOf(() => inv.saveProduct(w.a.manager, { sstid: '2720000000009', title: 'p', mu: 'ساعت' }))).toBe('INVALID');
  });
  it('a product in the services list can be edited in place', async () => {
    const id = await inv.saveProduct(w.a.manager, { sstid: '2720000000077', title: 'قدیمی', mu: '' });
    await inv.saveProduct(w.a.manager, { id, sstid: '2720000000077', title: 'جدید', mu: '1627', vatRate: '9' });
    const p = (await inv.listProducts(w.a.manager)).find((x) => x.id === id)!; expect(p.title).toBe('جدید'); expect(p.mu).toBe('1627'); expect(p.vatRate).toBe(9);
    expect((await inv.listProducts(w.a.manager)).filter((x) => x.sstid === '2720000000077')).toHaveLength(1);
  });
});
