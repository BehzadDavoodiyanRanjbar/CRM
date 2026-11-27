/** صورتحساب فروش (سامانه مؤدیان): تنظیمات، فهرست کالا/خدمت، ثبت/ویرایش/حذف فاکتور، قفل‌شدن پس از ارسال، فاکتور اصلاحی/ابطالی. فقط مدیر موسسه. */
import { and, desc, eq, ne } from 'drizzle-orm';
import { schema } from '@/db';
import { jalaliToIso, normalizeJalali } from '../jalali';
import { toEnDigits } from '../text';
import { calcItem, calcTotals, type ItemInput } from '../invoice/calc';
import { buildInvoiceJson, fullInvoice } from '../invoice/json';
import { validateInvoice, hasErrors } from '../invoice/validate';
import type { InvoiceInput, Issue, Party, RefInvoice, SendStatus } from '../invoice/types';
import { taxId } from '../invoice/taxid';
import { SCENARIOS } from '../invoice/scenarios';
import { parseUnitsText } from '../invoice/units-import';
import { MU_TITLES } from '../invoice/print-labels';
import { paymentsFromForm } from '../invoice/payments';
import { isReceivable, paidMap, settleStatus } from './receipts';
import { type Ctx, DalError, forbidden, invalid, need, notFound, one, str, tenantOf, todayOf } from './core';

const { taxSettings, taxProducts, taxUnits, invoices, invoiceItems, customers, counters, contracts, projects, dossiers, receiptAllocations } = schema;
const LOCKED: SendStatus[] = ['SENT', 'CONFIRMED'];

/** عدد از ورودی کاربر: ارقام فارسی/عربی، جداکننده‌ی هزارگان و «٫» پذیرفته می‌شود. */
export function toNum(v: unknown, label: string, opts: { required?: boolean; min?: number; max?: number } = {}): number | null {
  if (v === null || v === undefined || String(v).trim() === '') { if (opts.required) throw invalid(`${label} لازم است`); return null; }
  const n = Number(toEnDigits(String(v)).replace(/[,٬،\s]/g, '').replace(/٫/g, '.'));
  if (!Number.isFinite(n)) throw invalid(`${label} عدد معتبر نیست`);
  if (opts.min !== undefined && n < opts.min) throw invalid(`${label} نباید کمتر از ${opts.min} باشد`);
  if (opts.max !== undefined && n > opts.max) throw invalid(`${label} نباید بیشتر از ${opts.max} باشد`);
  return n;
}

/** کد واحد اندازه‌گیری: فقط عدد (حداکثر ۸ رقم)؛ خالی مجاز است. */
function muOf(v: unknown): string | null { const t = toEnDigits(String(v ?? '').trim()); if (!t) return null; if (!/^\d{1,8}$/.test(t)) throw invalid('واحد اندازه‌گیری باید کد عددی (حداکثر ۸ رقم) از جدول رسمی سازمان باشد'); return t; }

// ---------- تنظیمات مؤدیان ----------
export interface TaxSettingsInput { economicCode?: unknown; taxMemoryId?: unknown; branchCode?: unknown; env?: unknown; defaultVat?: unknown; defaultSstid?: unknown; timeoutSec?: unknown; connectRetries?: unknown; seller?: Partial<Record<SellerKey, unknown>> | null }
export const SELLER_KEYS = ['name', 'regNo', 'nationalId', 'postalCode', 'phone', 'city', 'province', 'address'] as const; export type SellerKey = (typeof SELLER_KEYS)[number]
export const sellerProfile = (json: string | null | undefined): Record<SellerKey, string> => { let o: Record<string, unknown> = {}; try { o = JSON.parse(json ?? '{}') ?? {}; } catch { /* خالی */ } return Object.fromEntries(SELLER_KEYS.map((k) => [k, String(o[k] ?? '')])) as Record<SellerKey, string>; }
export async function getTaxSettings(ctx: Ctx) {
  need(ctx, 'invoice.manage'); const t = tenantOf(ctx);
  const r = (await ctx.db.select().from(taxSettings).where(eq(taxSettings.tenantId, t)))[0];
  // کلید خصوصی هرگز برگردانده نمی‌شود
  return { economicCode: r?.economicCode ?? '', taxMemoryId: r?.taxMemoryId ?? '', branchCode: r?.branchCode ?? '', env: (r?.env ?? 'sandbox') as 'sandbox' | 'prod', defaultVat: r?.defaultVat ?? 10, defaultSstid: r?.defaultSstid ?? '', timeoutSec: r?.timeoutSec ?? 60, connectRetries: r?.connectRetries ?? 3, seller: sellerProfile(r?.sellerJson), hasPrivateKey: !!r?.privateKeyEnc };
}
export async function saveTaxSettings(ctx: Ctx, input: TaxSettingsInput) {
  need(ctx, 'invoice.manage'); const t = tenantOf(ctx);
  const economicCode = str(input.economicCode, 'کد اقتصادی فروشنده', 20, false); if (economicCode && !/^\d{11}$|^\d{14}$/.test(economicCode)) throw invalid('کد اقتصادی فروشنده باید ۱۱ یا ۱۴ رقم باشد');
  const tm = str(input.taxMemoryId, 'شناسه حافظه مالیاتی', 6, false)?.toUpperCase() ?? null; if (tm && !/^[A-Z0-9]{6}$/.test(tm)) throw invalid('شناسه حافظه مالیاتی باید دقیقاً ۶ کاراکتر (حرف/عدد انگلیسی) باشد');
  const env = String(input.env ?? 'sandbox'); if (env !== 'sandbox' && env !== 'prod') throw invalid('محیط باید sandbox یا prod باشد');
  const vat = toNum(input.defaultVat, 'نرخ ارزش‌افزوده', { min: 0, max: 100 }) ?? 10;
  const sst = str(input.defaultSstid, 'شناسه کالا/خدمت پیش‌فرض', 20, false); if (sst && !/^\d{13}$/.test(sst)) throw invalid('شناسه کالا/خدمت باید ۱۳ رقم باشد');
  const v = { economicCode, taxMemoryId: tm, branchCode: str(input.branchCode, 'کد شعبه', 20, false), env, defaultVat: vat, defaultSstid: sst, updatedAt: new Date() } as Record<string, unknown>;
  if (input.timeoutSec !== undefined) v.timeoutSec = Math.round(toNum(input.timeoutSec, 'مهلت پاسخ (ثانیه)', { min: 10, max: 300 }) ?? 60);
  if (input.connectRetries !== undefined) v.connectRetries = Math.round(toNum(input.connectRetries, 'تعداد تلاش مجدد', { min: 0, max: 6 }) ?? 3);
  if (input.seller) { const sp = Object.fromEntries(SELLER_KEYS.map((k) => [k, String(input.seller![k] ?? '').trim().slice(0, 500)])); v.sellerJson = JSON.stringify(sp); }
  const ex = (await ctx.db.select({ t: taxSettings.tenantId, env: taxSettings.env }).from(taxSettings).where(eq(taxSettings.tenantId, t)))[0];
  if (ex && ex.env !== env) Object.assign(v, { orgKeyId: null, orgPublicKey: null }); // کلید سازمان هر محیط جداست
  if (ex) await ctx.db.update(taxSettings).set(v).where(eq(taxSettings.tenantId, t)); else await ctx.db.insert(taxSettings).values({ tenantId: t, ...v });
}

// ---------- فهرست کالا/خدمت ----------
export async function listProducts(ctx: Ctx) {
  need(ctx, 'invoice.manage');
  return (await ctx.db.select().from(taxProducts).where(eq(taxProducts.tenantId, tenantOf(ctx)))).sort((a, b) => a.title.localeCompare(b.title, 'fa'));
}
export async function saveProduct(ctx: Ctx, input: { id?: string | null; sstid: unknown; title: unknown; mu?: unknown; vatRate?: unknown }) {
  need(ctx, 'invoice.manage'); const t = tenantOf(ctx);
  const sstid = toEnDigits(String(input.sstid ?? '').trim()); if (!/^\d{13}$/.test(sstid)) throw invalid('شناسه کالا/خدمت باید دقیقاً ۱۳ رقم باشد');
  const v = { sstid, title: str(input.title, 'شرح کالا/خدمت', 400)!, mu: muOf(input.mu), vatRate: toNum(input.vatRate, 'نرخ ارزش‌افزوده', { min: 0, max: 100 }) };
  const dup = (await ctx.db.select({ id: taxProducts.id }).from(taxProducts).where(and(eq(taxProducts.tenantId, t), eq(taxProducts.sstid, sstid))))[0];
  if (dup && dup.id !== input.id) throw new DalError('CONFLICT', 'این شناسه قبلاً در فهرست ثبت شده است');
  if (input.id) { one(await ctx.db.select({ id: taxProducts.id }).from(taxProducts).where(and(eq(taxProducts.id, input.id), eq(taxProducts.tenantId, t))), 'مورد پیدا نشد'); await ctx.db.update(taxProducts).set(v).where(and(eq(taxProducts.id, input.id), eq(taxProducts.tenantId, t))); return input.id; }
  return (await ctx.db.insert(taxProducts).output().values({ tenantId: t, ...v }))[0].id;
}
export async function deleteProduct(ctx: Ctx, id: string) {
  need(ctx, 'invoice.manage'); await ctx.db.delete(taxProducts).where(and(eq(taxProducts.id, id), eq(taxProducts.tenantId, tenantOf(ctx))));
}

// ---------- ورودی فرم فاکتور ----------
export interface InvoiceFormItem { sstid: unknown; sstt: unknown; mu?: unknown; am: unknown; fee: unknown; dis?: unknown; vra: unknown; odr?: unknown; odam?: unknown; olr?: unknown; olam?: unknown; refSstid?: unknown; extra?: Record<string, unknown> | null }
export interface InvoiceForm {
  customerId: string; projectId?: string | null; contractId?: string | null; dateJalali: unknown; timeHM?: unknown; serialNo?: unknown;
  inty?: unknown; inp?: unknown; ins?: unknown; setm?: unknown; cap?: unknown; insp?: unknown;
  refInvoiceId?: string | null; refTaxId?: unknown; extra?: Record<string, unknown> | null; notes?: unknown; items: InvoiceFormItem[];
  /** ردیف‌های ویرایشگر برای بخش پرداخت‌ها (تاریخ شمسی) */ payments?: Record<string, unknown>[] | null;
}

const nowTehranHM = () => new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Tehran' });

async function sellerOf(ctx: Ctx, t: string) {
  const r = (await ctx.db.select().from(taxSettings).where(eq(taxSettings.tenantId, t)))[0];
  return { economicCode: r?.economicCode ?? '', taxMemoryId: r?.taxMemoryId ?? '', branchCode: r?.branchCode ?? null };
}
const partyOf = (c: typeof customers.$inferSelect): Party => ({ personType: c.personType, economicCode: c.economicCode, nationalId: c.nationalId, postalCode: c.postalCode, branchCode: c.branchCode, passportNo: c.passportNo });

function toInput(ctx: Ctx, f: InvoiceForm, serialNo: number): { inv: InvoiceInput; dateJalali: string } {
  const dateJalali = normalizeJalali(String(f.dateJalali ?? '')); if (!dateJalali) throw invalid('تاریخ صدور (شمسی) معتبر نیست');
  const items: ItemInput[] = f.items.map((it, i) => {
    const r = i + 1;
    return {
      sstid: toEnDigits(String(it.sstid ?? '').trim()), sstt: String(it.sstt ?? '').trim(), mu: str(it.mu, 'واحد', 40, false),
      am: toNum(it.am, `تعداد ردیف ${r}`, { required: true, min: 0 })!, fee: toNum(it.fee, `مبلغ واحد ردیف ${r}`, { required: true, min: 0 })!,
      dis: toNum(it.dis, `تخفیف ردیف ${r}`, { min: 0 }), vra: toNum(it.vra, `نرخ مالیات ردیف ${r}`, { required: true, min: 0, max: 100 })!,
      odr: toNum(it.odr, `نرخ سایر مالیات ردیف ${r}`, { min: 0, max: 100 }), odam: toNum(it.odam, `سایر مالیات ردیف ${r}`, { min: 0 }),
      olr: toNum(it.olr, `نرخ سایر وجوه ردیف ${r}`, { min: 0, max: 100 }), olam: toNum(it.olam, `سایر وجوه ردیف ${r}`, { min: 0 }),
      refSstid: str(it.refSstid, 'کالای مرجع', 20, false), extra: (it.extra as ItemInput['extra']) ?? null,
    };
  });
  const extra: Record<string, unknown> = { ...(f.extra ?? {}) }; const rt = str(f.refTaxId, 'شماره مالیاتی مرجع', 40, false); if (rt) extra.refTaxId = rt.toUpperCase();
  const hm = String(f.timeHM ?? '').trim() || '12:00';
  const payments = paymentsFromForm(f.payments);
  if (payments.length) extra.payments = payments; else delete extra.payments;
  return { dateJalali, inv: { inty: Number(f.inty ?? 1), inp: Number(f.inp ?? 1), ins: Number(f.ins ?? 1), serialNo, dateGregorian: jalaliToIso(dateJalali), timeHM: toEnDigits(hm), setm: Number(f.setm ?? 1), cap: toNum(f.cap, 'مبلغ نقدی', { min: 0 }), insp: toNum(f.insp, 'مبلغ نسیه', { min: 0 }), extra, payments, items } };
}

async function refOf(ctx: Ctx, t: string, refId: string | null | undefined): Promise<(RefInvoice & { id: string; serialNo: number }) | null> {
  if (!refId) return null;
  const r = one(await ctx.db.select().from(invoices).where(and(eq(invoices.id, refId), eq(invoices.tenantId, t))), 'فاکتور مرجع پیدا نشد');
  const its = await ctx.db.select().from(invoiceItems).where(and(eq(invoiceItems.invoiceId, r.id), eq(invoiceItems.tenantId, t)));
  const { seller } = { seller: await sellerOf(ctx, t) };
  const taxNo = r.taxNo ?? (seller.taxMemoryId ? taxId(seller.taxMemoryId, r.dateGregorian, r.serialNo, r.timeHM) : '');
  return { id: r.id, serialNo: r.serialNo, taxId: taxNo, ins: r.ins, inty: r.inty, inp: r.inp, dateGregorian: r.dateGregorian, sendStatus: r.sendStatus as SendStatus, items: its.map((x) => ({ sstid: x.sstid, am: x.am, fee: x.fee, vra: x.vra })) };
}

/** سریال بعدی: شمارنده‌ی موسسه (و حداقل یکی بیشتر از بزرگ‌ترین سریال ثبت‌شده). */
async function nextSerial(ctx: Ctx, tx: Ctx['db'], t: string): Promise<number> {
  const key = 'invoice-serial';
  const maxRow = (await tx.select({ s: invoices.serialNo }).from(invoices).where(eq(invoices.tenantId, t))).reduce((m, r) => Math.max(m, Number(r.s)), 0);
  const cur = (await tx.select().from(counters).where(and(eq(counters.tenantId, t), eq(counters.key, key))))[0];
  const next = Math.max(cur ? Number(cur.value) : 0, maxRow) + 1;
  if (cur) await tx.update(counters).set({ value: next }).where(and(eq(counters.tenantId, t), eq(counters.key, key)));
  else await tx.insert(counters).values({ tenantId: t, key, value: next });
  void ctx; return next;
}

async function evaluate(ctx: Ctx, t: string, inv: InvoiceInput, customerId: string, ref: Awaited<ReturnType<typeof refOf>>): Promise<{ issues: Issue[]; buyer: Party; seller: Awaited<ReturnType<typeof sellerOf>> }> {
  const c = one(await ctx.db.select().from(customers).where(and(eq(customers.id, customerId), eq(customers.tenantId, t))), 'مشتری پیدا نشد');
  const seller = await sellerOf(ctx, t); const buyer = partyOf(c);
  const issues = validateInvoice(inv, { seller, buyer, todayGregorian: jalaliToIso(todayOf(ctx)), nowHM: nowTehranHM(), ref });
  return { issues, buyer, seller };
}

/** پس از تغییر/حذف فاکتور اصلاحی/ابطالی، پرچم Superseded مرجع از نو حساب می‌شود. */
async function refreshSuperseded(tx: Ctx['db'], t: string, refId: string | null | undefined) {
  if (!refId) return;
  const others = (await tx.select({ id: invoices.id, ins: invoices.ins }).from(invoices).where(and(eq(invoices.tenantId, t), eq(invoices.refInvoiceId, refId)))).filter((x) => x.ins === 2 || x.ins === 3);
  await tx.update(invoices).set({ superseded: others.length > 0 }).where(and(eq(invoices.id, refId), eq(invoices.tenantId, t)));
}

async function save(ctx: Ctx, f: InvoiceForm, existingId?: string): Promise<{ id: string; issues: Issue[]; status: SendStatus }> {
  need(ctx, 'invoice.manage'); const t = tenantOf(ctx);
  if (!Array.isArray(f.items) || f.items.length > 500) throw invalid('تعداد ردیف‌ها نامعتبر است (حداکثر ۵۰۰)');
  const old = existingId ? one(await ctx.db.select().from(invoices).where(and(eq(invoices.id, existingId), eq(invoices.tenantId, t))), 'فاکتور پیدا نشد') : null;
  if (old && LOCKED.includes(old.sendStatus as SendStatus)) throw forbidden('فاکتور ارسال‌شده قفل است؛ برای تغییر، فاکتور اصلاحی/ابطالی/برگشت از فروش صادر کنید');
  one(await ctx.db.select({ id: customers.id }).from(customers).where(and(eq(customers.id, f.customerId), eq(customers.tenantId, t))), 'مشتری پیدا نشد');
  if (f.projectId) one(await ctx.db.select({ id: projects.id }).from(projects).where(and(eq(projects.id, f.projectId), eq(projects.tenantId, t))), 'پروژه پیدا نشد');
  if (f.contractId) one(await ctx.db.select({ id: contracts.id }).from(contracts).where(and(eq(contracts.id, f.contractId), eq(contracts.tenantId, t))), 'قرارداد پیدا نشد');
  const ref = await refOf(ctx, t, f.refInvoiceId);
  if (ref && ref.id === existingId) throw invalid('فاکتور نمی‌تواند به خودش ارجاع دهد');

  return await ctx.db.transaction(async (tx) => {
    const wantSerial = toNum(f.serialNo, 'سریال', { min: 1 });
    const serialNo = wantSerial ?? (old ? Number(old.serialNo) : await nextSerial(ctx, tx as never, t));
    const { inv, dateJalali } = toInput(ctx, f, serialNo);
    if (ref) inv.extra = { ...(inv.extra ?? {}), refTaxId: (inv.extra?.refTaxId as string | undefined) || ref.taxId };
    const dup = (await tx.select({ id: invoices.id }).from(invoices).where(and(eq(invoices.tenantId, t), eq(invoices.serialNo, serialNo), old ? ne(invoices.id, old.id) : undefined)))[0];
    if (dup) throw new DalError('CONFLICT', `سریال ${serialNo} قبلاً استفاده شده است`);
    const { issues } = await evaluate({ ...ctx, db: tx as never }, t, inv, f.customerId, ref);
    const calcs = inv.items.map((it) => calcItem(inv.inp, it)); const tot = calcTotals(calcs);
    const status: SendStatus = hasErrors(issues) ? 'DRAFT' : 'READY';
    const vals = {
      customerId: f.customerId, projectId: f.projectId ?? null, contractId: f.contractId ?? null, serialNo, dateJalali, dateGregorian: inv.dateGregorian, timeHM: inv.timeHM,
      inty: inv.inty, inp: inv.inp, ins: inv.ins, setm: inv.setm, cap: inv.cap ?? null, insp: inv.insp ?? null, refInvoiceId: ref?.id ?? null, refTaxId: (inv.extra?.refTaxId as string | undefined) ?? null,
      ...tot, extraJson: JSON.stringify(inv.extra ?? {}), sendStatus: status, sendError: null as string | null, notes: str(f.notes, 'یادداشت', 1000, false), updatedAt: new Date(),
    };
    let id: string;
    if (old) { id = old.id; await tx.update(invoices).set(vals).where(and(eq(invoices.id, id), eq(invoices.tenantId, t))); await tx.delete(invoiceItems).where(and(eq(invoiceItems.invoiceId, id), eq(invoiceItems.tenantId, t))); }
    else id = (await tx.insert(invoices).output().values({ tenantId: t, createdById: ctx.userId, ...vals }))[0].id;
    for (let i = 0; i < inv.items.length; i++) {
      const it = inv.items[i], c = calcs[i];
      await tx.insert(invoiceItems).values({ tenantId: t, invoiceId: id, lineNo: i + 1, sstid: it.sstid, sstt: it.sstt, mu: it.mu ?? null, am: it.am, fee: it.fee, dis: it.dis ?? null, vra: it.vra, odr: it.odr ?? null, odam: it.odam ?? null, olr: it.olr ?? null, olam: it.olam ?? null, prdis: c.prdis, adis: c.adis, vam: c.vam, tsstam: c.tsstam, refSstid: it.refSstid ?? null, extraJson: it.extra ? JSON.stringify(it.extra) : null });
    }
    if (old?.refInvoiceId && old.refInvoiceId !== ref?.id) await refreshSuperseded(tx as never, t, old.refInvoiceId);
    await refreshSuperseded(tx as never, t, ref?.id);
    return { id, issues, status };
  });
}
export const createInvoice = (ctx: Ctx, f: InvoiceForm) => save(ctx, f);
export const updateInvoice = (ctx: Ctx, id: string, f: InvoiceForm) => save(ctx, f, id);

export async function deleteInvoice(ctx: Ctx, id: string) {
  need(ctx, 'invoice.manage'); const t = tenantOf(ctx);
  const inv = one(await ctx.db.select().from(invoices).where(and(eq(invoices.id, id), eq(invoices.tenantId, t))), 'فاکتور پیدا نشد');
  if (LOCKED.includes(inv.sendStatus as SendStatus)) throw forbidden('فاکتور ارسال‌شده قابل حذف نیست؛ فاکتور ابطالی صادر کنید');
  const used = (await ctx.db.select({ id: invoices.id }).from(invoices).where(and(eq(invoices.tenantId, t), eq(invoices.refInvoiceId, id))))[0];
  if (used) throw new DalError('CONFLICT', 'فاکتورهای دیگری به این فاکتور ارجاع دارند؛ ابتدا آن‌ها را حذف کنید');
  const rc = (await ctx.db.select({ id: receiptAllocations.id }).from(receiptAllocations).where(and(eq(receiptAllocations.tenantId, t), eq(receiptAllocations.invoiceId, id))))[0];
  if (rc) throw new DalError('CONFLICT', 'برای این فاکتور دریافت ثبت شده است؛ ابتدا تخصیص/دریافت مربوط را حذف کنید');
  await ctx.db.transaction(async (tx) => {
    await tx.delete(invoiceItems).where(and(eq(invoiceItems.invoiceId, id), eq(invoiceItems.tenantId, t)));
    await tx.delete(invoices).where(and(eq(invoices.id, id), eq(invoices.tenantId, t)));
    await refreshSuperseded(tx as never, t, inv.refInvoiceId);
  });
}

// ---------- خواندن ----------
export async function listInvoices(ctx: Ctx) {
  need(ctx, 'invoice.manage'); const t = tenantOf(ctx);
  const rows = await ctx.db.select({ i: invoices, c: customers.name }).from(invoices).innerJoin(customers, eq(customers.id, invoices.customerId)).where(eq(invoices.tenantId, t)).orderBy(desc(invoices.serialNo));
  const paid = await paidMap(ctx.db, t);
  return rows.map((r) => ({ paid: paid.get(r.i.id) ?? 0, settle: settleStatus(Number(r.i.tbill), paid.get(r.i.id) ?? 0), receivable: isReceivable(r.i), id: r.i.id, serialNo: Number(r.i.serialNo), dateJalali: r.i.dateJalali, inty: Number(r.i.inty ?? 1), pre: Number(r.i.tadis ?? 0), tax: Number(r.i.tvam ?? 0) + Number(r.i.todam ?? 0), sendEnv: (r.i.sendEnv ?? null) as 'sandbox' | 'prod' | null, customerId: r.i.customerId, customer: r.c, inp: r.i.inp, ins: r.i.ins, tbill: Number(r.i.tbill), status: r.i.sendStatus as SendStatus, taxNo: r.i.taxNo, superseded: r.i.superseded, sendError: r.i.sendError }));
}

export async function getInvoice(ctx: Ctx, id: string) {
  need(ctx, 'invoice.manage'); const t = tenantOf(ctx);
  const r = one(await ctx.db.select().from(invoices).where(and(eq(invoices.id, id), eq(invoices.tenantId, t))), 'فاکتور پیدا نشد');
  const its = (await ctx.db.select().from(invoiceItems).where(and(eq(invoiceItems.invoiceId, id), eq(invoiceItems.tenantId, t)))).sort((a, b) => a.lineNo - b.lineNo);
  const c = one(await ctx.db.select().from(customers).where(eq(customers.id, r.customerId)), 'مشتری پیدا نشد');
  const ref = await refOf(ctx, t, r.refInvoiceId);
  const extra = JSON.parse(r.extraJson ?? '{}') as Record<string, unknown>;
  const inv: InvoiceInput = { inty: r.inty, inp: r.inp, ins: r.ins, serialNo: Number(r.serialNo), dateGregorian: r.dateGregorian, timeHM: r.timeHM, setm: r.setm, cap: r.cap === null ? null : Number(r.cap), insp: r.insp === null ? null : Number(r.insp), extra, payments: Array.isArray(extra.payments) ? (extra.payments as NonNullable<InvoiceInput['payments']>) : null,
    items: its.map((x) => ({ sstid: x.sstid, sstt: x.sstt, mu: x.mu, am: x.am, fee: x.fee, dis: x.dis === null ? null : Number(x.dis), vra: x.vra, odr: x.odr, odam: x.odam === null ? null : Number(x.odam), olr: x.olr, olam: x.olam === null ? null : Number(x.olam), refSstid: x.refSstid, extra: x.extraJson ? JSON.parse(x.extraJson) : null })) };
  const seller = await sellerOf(ctx, t); const buyer = partyOf(c);
  const issues = validateInvoice(inv, { seller, buyer, todayGregorian: jalaliToIso(todayOf(ctx)), nowHM: nowTehranHM(), ref });
  const json = seller.taxMemoryId ? fullInvoice(buildInvoiceJson(inv, { seller, buyer })) : null;
  const allocs = await ctx.db.select({ a: receiptAllocations, d: schema.receipts.dateJalali, m: schema.receipts.method, n: schema.receipts.refNo }).from(receiptAllocations).innerJoin(schema.receipts, eq(schema.receipts.id, receiptAllocations.receiptId)).where(and(eq(receiptAllocations.invoiceId, id), eq(receiptAllocations.tenantId, t)));
  const paidAmt = allocs.reduce((n, x) => n + Number(x.a.amount), 0);
  const settlement = { paid: paidAmt, remaining: Number(r.tbill) - paidAmt, status: settleStatus(Number(r.tbill), paidAmt), receivable: isReceivable(r), allocations: allocs.map((x) => ({ receiptId: x.a.receiptId, amount: Number(x.a.amount), dateJalali: x.d, method: x.m, refNo: x.n })) };
  return { settlement, invoice: r, items: its, customer: c, issues, ref, extra, locked: LOCKED.includes(r.sendStatus as SendStatus), taxNo: r.taxNo ?? (seller.taxMemoryId ? taxId(seller.taxMemoryId, r.dateGregorian, Number(r.serialNo), r.timeHM) : null), json };
}

/** پیش‌نویس فاکتور از روی قرارداد: یک ردیف با موضوع و مبلغ قرارداد (نرخ/شناسه از تنظیمات). مبلغ قرارداد «بدون مالیات» فرض می‌شود. */
export async function draftFromContract(ctx: Ctx, contractId: string): Promise<InvoiceForm> {
  need(ctx, 'invoice.manage'); const t = tenantOf(ctx);
  const c = one(await ctx.db.select().from(contracts).where(and(eq(contracts.id, contractId), eq(contracts.tenantId, t))), 'قرارداد پیدا نشد');
  const st = await getTaxSettings(ctx);
  void dossiers; void notFound;
  return { customerId: c.customerId, projectId: c.projectId, contractId: c.id, dateJalali: todayOf(ctx), timeHM: '12:00', inty: 1, inp: 1, ins: 1, setm: 2, items: [{ sstid: st.defaultSstid, sstt: c.title, mu: '', am: 1, fee: c.amountRial ?? 0, vra: st.defaultVat }] };
}

/** داده‌ی برگه‌ی چاپ فاکتور: فاکتور + مشخصات فروشنده (نام موسسه اگر نام شخص ثبت نشده باشد). */
export async function getInvoiceForPrint(ctx: Ctx, id: string) {
  const g = await getInvoice(ctx, id); const t = tenantOf(ctx);
  const r = (await ctx.db.select().from(taxSettings).where(eq(taxSettings.tenantId, t)))[0];
  const tn = (await ctx.db.select({ name: schema.tenants.name }).from(schema.tenants).where(eq(schema.tenants.id, t)))[0];
  const sp = sellerProfile(r?.sellerJson); if (!sp.name) sp.name = tn?.name ?? '';
  return { ...g, seller: { ...sp, economicCode: r?.economicCode ?? '', branchCode: r?.branchCode ?? '' }, sendEnv: g.invoice.sendEnv ?? null };
}

/** JSON نهایی فاکتورهای «آماده ارسال» (فقط برای مدیر) */
export async function readyInvoicesJson(ctx: Ctx) {
  const rows = (await listInvoices(ctx)).filter((x) => x.status === 'READY' && !x.superseded).sort((a, b) => a.serialNo - b.serialNo);
  const out: { serialNo: number; json: unknown }[] = [];
  for (const x of rows) { const g = await getInvoice(ctx, x.id); if (g.json) out.push({ serialNo: x.serialNo, json: g.json }); }
  return out;
}

// ---------- اصلاحی / ابطالی / برگشت از فروش ----------
export type RefKind = 2 | 3 | 4;
/** چه عملیاتی روی یک فاکتور ثبت‌شده مجاز است (برای دکمه‌های فهرست و صفحه‌ی فاکتور). */
export function refActions(r: { ins: number; inp: number; sendStatus: string; superseded: boolean | number }) {
  const ok = LOCKED.includes(r.sendStatus as SendStatus) && r.ins !== 3 && !r.superseded;
  return { correct: ok && r.ins !== 4, cancel: ok, ret: ok && r.ins !== 4 && r.inp !== 8 && r.inp !== 11 };
}
const REF_NAME: Record<RefKind, string> = { 2: 'اصلاحی', 3: 'ابطالی', 4: 'برگشت از فروش' };
export const refKindName = (k: number) => REF_NAME[k as RefKind] ?? '';

/** پیش‌نویس فاکتور اصلاحی/ابطالی/برگشت از روی فاکتور ارسال‌شده؛ ردیف‌ها کپی می‌شوند و به ردیف مرجع اشاره می‌کنند. */
export async function draftFromRef(ctx: Ctx, refId: string, kind: RefKind): Promise<InvoiceForm> {
  need(ctx, 'invoice.manage');
  const g = await getInvoice(ctx, refId); const r = g.invoice;
  if (![2, 3, 4].includes(kind)) throw invalid('نوع صورتحساب نامعتبر است');
  if (!LOCKED.includes(r.sendStatus as SendStatus)) throw invalid('اصلاحی، ابطالی و برگشت فقط برای فاکتور ارسال‌شده یا تأییدشده ممکن است؛ فاکتور ارسال‌نشده را مستقیم ویرایش یا حذف کنید');
  if (r.ins === 3) throw invalid('فاکتور ابطالی قابل اصلاح، ابطال یا برگشت نیست');
  if (r.superseded) throw invalid('این فاکتور قبلاً اصلاح یا ابطال شده است؛ فاکتور اصلاحیِ بعدی را مرجع قرار دهید');
  const a = refActions(r);
  if (kind === 2 && !a.correct) throw invalid('فاکتور برگشت از فروش را نمی‌توان اصلاح کرد؛ در صورت لزوم آن را ابطال کنید');
  if (kind === 4 && !a.ret) throw invalid('برای این فاکتور «برگشت از فروش» مجاز نیست');
  const { refTaxId: _drop, payments: _pay, ...extra } = g.extra as Record<string, unknown>; void _drop; void _pay;
  const refDate = r.dateJalali; const today = todayOf(ctx);
  const hm = new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Tehran' });
  return {
    customerId: r.customerId, projectId: kind === 2 ? r.projectId : null, contractId: kind === 2 ? r.contractId : null,
    dateJalali: today > refDate ? today : refDate, timeHM: hm, inty: r.inty, inp: r.inp, ins: kind, setm: r.setm, cap: r.cap, insp: r.insp,
    refInvoiceId: r.id, refTaxId: g.taxNo, extra, notes: null,
    items: g.items.map((x) => ({ sstid: x.sstid, sstt: x.sstt, mu: x.mu, am: x.am, fee: x.fee, dis: x.dis, vra: x.vra, odr: x.odr, olr: x.olr, refSstid: x.sstid })),
  };
}
/** ابطال یک‌مرحله‌ای: فاکتور «ابطالی» (بدنه‌ی خالی در JSON) ساخته می‌شود و آماده‌ی ارسال است. */
export async function createCancelInvoice(ctx: Ctx, refId: string) { return createInvoice(ctx, await draftFromRef(ctx, refId, 3)); }

/** ساخت پیش‌نویس سناریوی آزمایشی T1..T9؛ فقط وقتی محیط فعال Sandbox است. */
export async function createScenarioDraft(ctx: Ctx, id: string, opts: { customerId?: string | null; refId?: string | null }) {
  need(ctx, 'invoice.manage'); const t = tenantOf(ctx);
  const st = (await ctx.db.select().from(taxSettings).where(eq(taxSettings.tenantId, t)))[0];
  if ((st?.env ?? 'sandbox') !== 'sandbox') throw invalid('سناریوهای آزمایشی فقط در محیط آزمایشی (Sandbox) مجاز است؛ محیط فعال را عوض کنید');
  const sc = SCENARIOS.find((x) => x.id === id); if (!sc) throw invalid('سناریو نامعتبر است');
  if (sc.needsRef) {
    if (!opts.refId) throw invalid('برای این سناریو فاکتور مرجع را انتخاب کنید');
    const ref = (await ctx.db.select().from(invoices).where(and(eq(invoices.tenantId, t), eq(invoices.id, opts.refId))))[0];
    if (!ref) throw new DalError('NOT_FOUND', 'فاکتور مرجع پیدا نشد'); if ((ref.sendEnv ?? 'sandbox') !== 'sandbox') throw invalid('فاکتور مرجع باید در محیط آزمایشی ارسال شده باشد');
    if (sc.needsRef === 3) return createCancelInvoice(ctx, opts.refId);
    const f = await draftFromRef(ctx, opts.refId, sc.needsRef);
    if (sc.needsRef === 2 && f.items[0]) f.items[0] = { ...f.items[0], fee: Math.max(1, Math.round(Number(f.items[0].fee) * 0.9)) };
    return createInvoice(ctx, f);
  }
  if (!opts.customerId) throw invalid('مشتری را انتخاب کنید');
  if (!st?.defaultSstid) throw invalid('شناسه کالا/خدمت پیش‌فرض در تنظیمات مؤدیان ثبت نشده است');
  const vat = st.defaultVat ?? 10; const sstid = st.defaultSstid; const hm = nowTehranHM();
  const base = { customerId: opts.customerId, dateJalali: todayOf(ctx), timeHM: hm, inty: 1, inp: 1, ins: 1, setm: 1 } as InvoiceForm;
  const item = (o: Partial<InvoiceFormItem> = {}): InvoiceFormItem => ({ sstid, sstt: 'خدمات حسابداری (سناریو ' + id + ')', am: 1, fee: 1_000_000, vra: vat, ...o });
  const forms: Record<string, InvoiceForm> = {
    T1: { ...base, items: [item()] },
    T2: { ...base, setm: 2, items: [item()] },
    T3: { ...base, setm: 3, cap: Math.round((1_000_000 * (1 + Number(vat) / 100)) / 2), insp: Math.round((1_000_000 * (1 + Number(vat) / 100)) / 2), items: [item()] },
    T4: { ...base, items: [item({ dis: 100_000 })] },
    T5: { ...base, items: [item(), item({ fee: 500_000, vra: 0 })] },
    T9: { ...base, inty: 2, setm: 1, items: [item()] },
  };
  return createInvoice(ctx, forms[id]);
}

// ---------- واحدهای اندازه‌گیری ----------
export async function listUnits(ctx: Ctx) {
  need(ctx, 'invoice.manage');
  return (await ctx.db.select().from(taxUnits).where(eq(taxUnits.tenantId, tenantOf(ctx)))).sort((a, b) => Number(a.code) - Number(b.code));
}
/** عنوان هر کد: فهرست خود موسسه، و برای کدهای ثبت‌نشده چند کد رایج داخلی. */
export async function unitTitles(ctx: Ctx): Promise<Record<string, string>> {
  const out: Record<string, string> = { ...MU_TITLES }; for (const u of await listUnits(ctx)) out[u.code] = u.title; return out;
}
export async function saveUnit(ctx: Ctx, input: { code: unknown; title: unknown }) {
  need(ctx, 'invoice.manage'); const t = tenantOf(ctx); const code = toEnDigits(String(input.code ?? '').trim());
  if (!/^\d{1,8}$/.test(code)) throw invalid('کد واحد باید عدد (حداکثر ۸ رقم) باشد');
  const title = str(input.title, 'عنوان واحد', 200)!;
  const ex = (await ctx.db.select({ id: taxUnits.id }).from(taxUnits).where(and(eq(taxUnits.tenantId, t), eq(taxUnits.code, code))))[0];
  if (ex) await ctx.db.update(taxUnits).set({ title }).where(eq(taxUnits.id, ex.id)); else await ctx.db.insert(taxUnits).values({ tenantId: t, code, title });
}
export async function deleteUnit(ctx: Ctx, id: string) { need(ctx, 'invoice.manage'); await ctx.db.delete(taxUnits).where(and(eq(taxUnits.id, id), eq(taxUnits.tenantId, tenantOf(ctx)))); }
/** ورود گروهی از متن؛ کد تکراری عنوانش به‌روز می‌شود. */
export async function importUnits(ctx: Ctx, text: string) {
  need(ctx, 'invoice.manage'); const t = tenantOf(ctx); const { rows, skipped } = parseUnitsText(text);
  if (!rows.length) throw invalid('هیچ سطر معتبری پیدا نشد؛ هر سطر باید «کد، عنوان» باشد (مثلاً 1627 عدد)');
  const have = new Map((await ctx.db.select().from(taxUnits).where(eq(taxUnits.tenantId, t))).map((u) => [u.code, u]));
  let added = 0, updated = 0;
  for (const r of rows) { const e = have.get(r.code); if (!e) { await ctx.db.insert(taxUnits).values({ tenantId: t, code: r.code, title: r.title }); added++; } else if (e.title !== r.title) { await ctx.db.update(taxUnits).set({ title: r.title }).where(eq(taxUnits.id, e.id)); updated++; } }
  return { added, updated, skipped };
}
