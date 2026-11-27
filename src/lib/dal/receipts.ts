/** دریافت‌ها از مشتری، تخصیص به فاکتورها، وضعیت تسویه‌ی فاکتور، دفتر حساب مشتری و سن مطالبات. فقط مدیر موسسه ('invoice.manage'). */
import { and, desc, eq, inArray } from 'drizzle-orm';
import { schema } from '@/db';
import { jalaliToIso, normalizeJalali } from '../jalali';
import { type Ctx, DalError, invalid, need, notFound, one, str, tenantOf, todayOf } from './core';
import { toNum } from './invoices';

const { receipts, receiptAllocations, invoices, customers } = schema;
const chunk = <T,>(a: T[], n = 500) => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, i * n + n));

export const RECEIPT_METHODS = { CASH: 'نقد', TRANSFER: 'واریز / حواله بانکی', CARD: 'کارت / پوز', CHEQUE: 'چک', OTHER: 'سایر' } as const;
export type ReceiptMethod = keyof typeof RECEIPT_METHODS;
export type SettleStatus = 'UNPAID' | 'PARTIAL' | 'PAID';

/** فاکتوری که می‌توان برایش وصول ثبت کرد: «اصلی/اصلاحی»، جایگزین‌نشده. ابطالی/برگشتی بدهی ایجاد نمی‌کند (برگشتی از بدهی کم می‌کند). */
export const isReceivable = (i: { ins: number; superseded: boolean | number }) => (i.ins === 1 || i.ins === 2) && !i.superseded;
/** علامت اثر فاکتور بر مانده‌ی مشتری: اصلی/اصلاحی +، برگشت از فروش −، ابطالی/جایگزین‌شده ۰ (نیازمند تأیید با مرحله‌ی ۵). */
export const ledgerSign = (i: { ins: number; superseded: boolean | number }) => (i.superseded || i.ins === 3 ? 0 : i.ins === 4 ? -1 : 1);

export function settleStatus(total: number, paid: number): SettleStatus { return paid <= 0 ? 'UNPAID' : paid >= total ? 'PAID' : 'PARTIAL'; }

/** جمع تخصیص‌یافته به هر فاکتور (بارگذاری یک‌جا؛ بدون N+1). */
export async function paidMap(db: Ctx['db'], t: string, invoiceIds?: string[]): Promise<Map<string, number>> {
  const m = new Map<string, number>();
  const add = (rows: { invoiceId: string; amount: unknown }[]) => { for (const r of rows) m.set(r.invoiceId, (m.get(r.invoiceId) ?? 0) + Number(r.amount)); };
  if (!invoiceIds) add(await db.select({ invoiceId: receiptAllocations.invoiceId, amount: receiptAllocations.amount }).from(receiptAllocations).where(eq(receiptAllocations.tenantId, t)));
  else for (const c of chunk(invoiceIds)) add(await db.select({ invoiceId: receiptAllocations.invoiceId, amount: receiptAllocations.amount }).from(receiptAllocations).where(and(eq(receiptAllocations.tenantId, t), inArray(receiptAllocations.invoiceId, c))));
  return m;
}

export interface AllocInput { invoiceId: unknown; amount: unknown }
export interface ReceiptForm { customerId: unknown; dateJalali: unknown; amount: unknown; method?: unknown; refNo?: unknown; notes?: unknown; allocations?: AllocInput[]; autoAllocate?: boolean }

/** تخصیص‌ها را اعتبارسنجی می‌کند: فاکتور از همان مشتری و قابل‌وصول، مبلغ مثبت، جمع ≤ مبلغ دریافت، هر فاکتور ≤ مانده‌اش (به‌جز تخصیص‌های همین دریافت). */
async function checkAllocs(db: Ctx['db'], t: string, customerId: string, amount: number, raw: AllocInput[], receiptId: string | null) {
  const merged = new Map<string, number>();
  for (const a of raw) {
    const n = toNum(a.amount, 'مبلغ تخصیص', { min: 0 }); if (!n) continue;
    if (!Number.isInteger(n)) throw invalid('مبلغ تخصیص باید عدد صحیح ریال باشد');
    const id = String(a.invoiceId ?? ''); merged.set(id, (merged.get(id) ?? 0) + n);
  }
  const ids = [...merged.keys()]; if (!ids.length) return [] as { invoiceId: string; amount: number }[];
  const total = [...merged.values()].reduce((x, y) => x + y, 0);
  if (total > amount) throw invalid('جمع تخصیص‌ها از مبلغ دریافت بیشتر است');
  const invs: (typeof invoices.$inferSelect)[] = [];
  for (const c of chunk(ids)) invs.push(...await db.select().from(invoices).where(and(eq(invoices.tenantId, t), inArray(invoices.id, c))));
  const paid = await paidMap(db, t, ids);
  if (receiptId) { const own = await db.select().from(receiptAllocations).where(and(eq(receiptAllocations.tenantId, t), eq(receiptAllocations.receiptId, receiptId))); for (const o of own) paid.set(o.invoiceId, (paid.get(o.invoiceId) ?? 0) - Number(o.amount)); }
  for (const [id, n] of merged) {
    const i = invs.find((x) => x.id === id); if (!i) throw notFound('فاکتور پیدا نشد');
    if (i.customerId !== customerId) throw invalid(`فاکتور ${Number(i.serialNo)} متعلق به این مشتری نیست`);
    if (!isReceivable(i)) throw invalid(`برای فاکتور ${Number(i.serialNo)} نمی‌توان دریافت ثبت کرد (ابطالی، برگشتی یا جایگزین‌شده)`);
    const rem = Number(i.tbill) - (paid.get(id) ?? 0);
    if (n > rem) throw invalid(`مبلغ تخصیص به فاکتور ${Number(i.serialNo)} از مانده‌ی آن (${rem.toLocaleString('en-US')} ریال) بیشتر است`);
  }
  return [...merged].map(([invoiceId, a]) => ({ invoiceId, amount: a }));
}

/** تخصیص خودکار به قدیمی‌ترین فاکتورهای باز مشتری (FIFO). */
async function fifo(db: Ctx['db'], t: string, customerId: string, amount: number, receiptId: string | null): Promise<AllocInput[]> {
  const invs = (await db.select().from(invoices).where(and(eq(invoices.tenantId, t), eq(invoices.customerId, customerId)))).filter(isReceivable)
    .sort((a, b) => a.dateGregorian.localeCompare(b.dateGregorian) || Number(a.serialNo) - Number(b.serialNo));
  const paid = await paidMap(db, t, invs.map((i) => i.id));
  if (receiptId) { const own = await db.select().from(receiptAllocations).where(and(eq(receiptAllocations.tenantId, t), eq(receiptAllocations.receiptId, receiptId))); for (const o of own) paid.set(o.invoiceId, (paid.get(o.invoiceId) ?? 0) - Number(o.amount)); }
  const out: AllocInput[] = []; let left = amount;
  for (const i of invs) { if (left <= 0) break; const rem = Number(i.tbill) - (paid.get(i.id) ?? 0); if (rem <= 0) continue; const x = Math.min(rem, left); out.push({ invoiceId: i.id, amount: x }); left -= x; }
  return out;
}

function parseForm(ctx: Ctx, f: ReceiptForm) {
  const dateJalali = normalizeJalali(String(f.dateJalali ?? '')); if (!dateJalali) throw invalid('تاریخ دریافت (شمسی) معتبر نیست');
  const dateGregorian = jalaliToIso(dateJalali); if (dateGregorian > jalaliToIso(todayOf(ctx))) throw invalid('تاریخ دریافت نمی‌تواند در آینده باشد');
  const amount = toNum(f.amount, 'مبلغ دریافت', { required: true, min: 1 })!; if (!Number.isInteger(amount)) throw invalid('مبلغ دریافت باید عدد صحیح ریال باشد');
  const method = String(f.method ?? 'TRANSFER') as ReceiptMethod; if (!(method in RECEIPT_METHODS)) throw invalid('روش دریافت نامعتبر است');
  return { dateJalali, dateGregorian, amount, method, refNo: str(f.refNo, 'شماره پیگیری/چک', 80, false), notes: str(f.notes, 'توضیحات', 2000, false) };
}

export async function createReceipt(ctx: Ctx, f: ReceiptForm) {
  need(ctx, 'invoice.manage'); const t = tenantOf(ctx);
  const customerId = String(f.customerId ?? ''); one(await ctx.db.select({ id: customers.id }).from(customers).where(and(eq(customers.id, customerId), eq(customers.tenantId, t))), 'مشتری پیدا نشد');
  const v = parseForm(ctx, f);
  return await ctx.db.transaction(async (tx) => {
    const raw = f.autoAllocate ? await fifo(tx as never, t, customerId, v.amount, null) : (f.allocations ?? []);
    const allocs = await checkAllocs(tx as never, t, customerId, v.amount, raw, null);
    const id = (await tx.insert(receipts).output().values({ tenantId: t, customerId, ...v, createdById: ctx.userId }))[0].id;
    for (const a of allocs) await tx.insert(receiptAllocations).values({ tenantId: t, receiptId: id, ...a });
    return id;
  });
}

/** جایگزینی کامل تخصیص‌های یک دریافت (مبلغ و تاریخ ثابت می‌مانند). */
export async function setAllocations(ctx: Ctx, receiptId: string, allocations: AllocInput[], auto = false) {
  need(ctx, 'invoice.manage'); const t = tenantOf(ctx);
  await ctx.db.transaction(async (tx) => {
    const r = one(await tx.select().from(receipts).where(and(eq(receipts.id, receiptId), eq(receipts.tenantId, t))), 'دریافت پیدا نشد');
    const raw = auto ? await fifo(tx as never, t, r.customerId, Number(r.amount), receiptId) : allocations;
    const allocs = await checkAllocs(tx as never, t, r.customerId, Number(r.amount), raw, receiptId);
    await tx.delete(receiptAllocations).where(and(eq(receiptAllocations.receiptId, receiptId), eq(receiptAllocations.tenantId, t)));
    for (const a of allocs) await tx.insert(receiptAllocations).values({ tenantId: t, receiptId, ...a });
  });
}

export async function deleteReceipt(ctx: Ctx, id: string) {
  need(ctx, 'invoice.manage'); const t = tenantOf(ctx);
  await ctx.db.transaction(async (tx) => {
    one(await tx.select({ id: receipts.id }).from(receipts).where(and(eq(receipts.id, id), eq(receipts.tenantId, t))), 'دریافت پیدا نشد');
    await tx.delete(receiptAllocations).where(and(eq(receiptAllocations.receiptId, id), eq(receiptAllocations.tenantId, t)));
    await tx.delete(receipts).where(and(eq(receipts.id, id), eq(receipts.tenantId, t)));
  });
}

export async function listReceipts(ctx: Ctx) {
  need(ctx, 'invoice.manage'); const t = tenantOf(ctx);
  const rows = await ctx.db.select({ r: receipts, c: customers.name }).from(receipts).innerJoin(customers, eq(customers.id, receipts.customerId)).where(eq(receipts.tenantId, t)).orderBy(desc(receipts.dateGregorian), desc(receipts.createdAt));
  const al = await ctx.db.select().from(receiptAllocations).where(eq(receiptAllocations.tenantId, t));
  const sum = new Map<string, number>(); for (const a of al) sum.set(a.receiptId, (sum.get(a.receiptId) ?? 0) + Number(a.amount));
  return rows.map((x) => { const amount = Number(x.r.amount); const allocated = sum.get(x.r.id) ?? 0; return { id: x.r.id, customerId: x.r.customerId, customer: x.c, dateJalali: x.r.dateJalali, amount, method: x.r.method as ReceiptMethod, refNo: x.r.refNo, allocated, unallocated: amount - allocated }; });
}

export async function getReceipt(ctx: Ctx, id: string) {
  need(ctx, 'invoice.manage'); const t = tenantOf(ctx);
  const r = one(await ctx.db.select().from(receipts).where(and(eq(receipts.id, id), eq(receipts.tenantId, t))), 'دریافت پیدا نشد');
  const customer = one(await ctx.db.select().from(customers).where(eq(customers.id, r.customerId)), 'مشتری پیدا نشد');
  const own = await ctx.db.select().from(receiptAllocations).where(and(eq(receiptAllocations.receiptId, id), eq(receiptAllocations.tenantId, t)));
  const invs = (await ctx.db.select().from(invoices).where(and(eq(invoices.tenantId, t), eq(invoices.customerId, r.customerId)))).filter(isReceivable)
    .sort((a, b) => a.dateGregorian.localeCompare(b.dateGregorian) || Number(a.serialNo) - Number(b.serialNo));
  const paid = await paidMap(ctx.db, t, invs.map((i) => i.id));
  const mine = new Map(own.map((a) => [a.invoiceId, Number(a.amount)]));
  const open = invs.map((i) => { const total = Number(i.tbill); const p = paid.get(i.id) ?? 0; const m = mine.get(i.id) ?? 0; return { id: i.id, serialNo: Number(i.serialNo), dateJalali: i.dateJalali, total, otherPaid: p - m, remaining: total - (p - m), current: m }; }).filter((x) => x.remaining > 0 || x.current > 0);
  const allocated = [...mine.values()].reduce((a, b) => a + b, 0);
  return { receipt: { ...r, amount: Number(r.amount) }, customer, open, allocated, unallocated: Number(r.amount) - allocated };
}

/** دفتر حساب مشتری: فاکتورها (بدهکار) و دریافت‌ها (بستانکار) به‌ترتیب زمان، با مانده‌ی جاری. مانده‌ی مثبت = مشتری بدهکار است. */
export async function customerLedger(ctx: Ctx, customerId: string) {
  need(ctx, 'invoice.manage'); const t = tenantOf(ctx);
  const customer = one(await ctx.db.select().from(customers).where(and(eq(customers.id, customerId), eq(customers.tenantId, t))), 'مشتری پیدا نشد');
  const invs = await ctx.db.select().from(invoices).where(and(eq(invoices.tenantId, t), eq(invoices.customerId, customerId)));
  const recs = await ctx.db.select().from(receipts).where(and(eq(receipts.tenantId, t), eq(receipts.customerId, customerId)));
  const paid = await paidMap(ctx.db, t, invs.map((i) => i.id));
  type E = { kind: 'invoice' | 'receipt'; id: string; date: string; dateJalali: string; label: string; debit: number; credit: number; balance: number; ord: number };
  const es: Omit<E, 'balance'>[] = [];
  for (const i of invs) { const s = ledgerSign(i); if (!s) continue; const v = Number(i.tbill); es.push({ kind: 'invoice', id: i.id, date: i.dateGregorian, dateJalali: i.dateJalali, label: `فاکتور ${Number(i.serialNo)}${i.ins === 4 ? ' (برگشت از فروش)' : ''}`, debit: s > 0 ? v : 0, credit: s < 0 ? v : 0, ord: Number(i.serialNo) }); }
  for (const r of recs) es.push({ kind: 'receipt', id: r.id, date: r.dateGregorian, dateJalali: r.dateJalali, label: `دریافت ${RECEIPT_METHODS[r.method as ReceiptMethod] ?? r.method}${r.refNo ? ' — ' + r.refNo : ''}`, debit: 0, credit: Number(r.amount), ord: r.createdAt.getTime() });
  es.sort((a, b) => a.date.localeCompare(b.date) || (a.kind === b.kind ? a.ord - b.ord : a.kind === 'invoice' ? -1 : 1));
  let bal = 0; const entries: E[] = es.map((e) => { bal += e.debit - e.credit; return { ...e, balance: bal }; });
  const allocatedTotal = [...paid.values()].reduce((a, b) => a + b, 0);
  const receivedTotal = recs.reduce((a, r) => a + Number(r.amount), 0);
  const openInvoices = invs.filter(isReceivable).map((i) => ({ id: i.id, serialNo: Number(i.serialNo), dateJalali: i.dateJalali, dateGregorian: i.dateGregorian, total: Number(i.tbill), paid: paid.get(i.id) ?? 0, remaining: Number(i.tbill) - (paid.get(i.id) ?? 0) })).filter((x) => x.remaining > 0);
  return { customer, entries, balance: bal, invoiced: entries.reduce((a, e) => a + e.debit, 0), received: receivedTotal, unallocated: receivedTotal - allocatedTotal, openInvoices };
}

/** سن مطالبات: مانده‌ی فاکتورهای باز به تفکیک مشتری و بازه‌ی روزهای گذشته از تاریخ صدور. */
export const AGING_BUCKETS = ['۰–۳۰', '۳۱–۶۰', '۶۱–۹۰', 'بیش از ۹۰'] as const;
export async function receivablesAging(ctx: Ctx) {
  need(ctx, 'invoice.manage'); const t = tenantOf(ctx);
  const invs = (await ctx.db.select({ i: invoices, c: customers.name }).from(invoices).innerJoin(customers, eq(customers.id, invoices.customerId)).where(eq(invoices.tenantId, t))).filter((x) => isReceivable(x.i));
  const paid = await paidMap(ctx.db, t);
  const today = Date.parse(jalaliToIso(todayOf(ctx)));
  const byCust = new Map<string, { customerId: string; customer: string; buckets: number[]; total: number }>();
  for (const { i, c } of invs) {
    const rem = Number(i.tbill) - (paid.get(i.id) ?? 0); if (rem <= 0) continue;
    const days = Math.max(0, Math.floor((today - Date.parse(i.dateGregorian)) / 86400000));
    const b = days <= 30 ? 0 : days <= 60 ? 1 : days <= 90 ? 2 : 3;
    const row = byCust.get(i.customerId) ?? { customerId: i.customerId, customer: c, buckets: [0, 0, 0, 0], total: 0 };
    row.buckets[b] += rem; row.total += rem; byCust.set(i.customerId, row);
  }
  const rows = [...byCust.values()].sort((a, b) => b.total - a.total);
  return { rows, totals: [0, 1, 2, 3].map((k) => rows.reduce((n, r) => n + r.buckets[k], 0)), total: rows.reduce((n, r) => n + r.total, 0) };
}
void DalError;
