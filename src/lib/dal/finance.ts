import { and, eq } from 'drizzle-orm';
import { schema } from '@/db';
import { parseJalali, normalizeJalali } from '../jalali';
import { toEnDigits } from '../text';
import { type Ctx, invalid, need, notFound, one, str, tenantOf, todayOf } from './core';
import { listProjects } from './crm';

const { projects, payments, contracts } = schema;

/** حق‌الزحمه‌ی مؤثر هر پروژه: جمع مبلغ قراردادهای غیرلغوشده‌ی آن؛ اگر قراردادی با مبلغ نبود، مقدار دستی پروژه. */
async function contractFees(ctx: Ctx) {
  const m = new Map<string, number>();
  for (const c of (await ctx.db.select().from(contracts).where(eq(contracts.tenantId, tenantOf(ctx)))))
    if (c.projectId && c.status !== 'CANCELLED' && c.amountRial !== null) m.set(c.projectId, (m.get(c.projectId) ?? 0) + c.amountRial);
  return m;
}
const MAX_RIAL = 9_000_000_000_000; // سقف منطقی برای جلوگیری از خطای ورود

/** مبلغ ریالی از ورودی کاربر (ارقام فارسی و جداکننده مجاز). */
export function parseRial(v: unknown, label: string, allowEmpty = false): number | null {
  const raw = toEnDigits(String(v ?? '')).replace(/[,٬\s]/g, '');
  if (raw === '') { if (allowEmpty) return null; throw invalid(`${label} لازم است`); }
  if (!/^\d+$/.test(raw)) throw invalid(`${label} باید عدد صحیح (ریال) باشد`);
  const n = Number(raw);
  if (n > MAX_RIAL || (!allowEmpty && n <= 0)) throw invalid(`${label} معتبر نیست`);
  return n;
}

async function projectOf(ctx: Ctx, id: string) {
  const t = tenantOf(ctx);
  return one(await ctx.db.select().from(projects).where(and(eq(projects.id, id), eq(projects.tenantId, t))), 'پروژه پیدا نشد');
}

export async function setProjectFee(ctx: Ctx, projectId: string, fee: unknown) {
  need(ctx, 'finance.manage'); await projectOf(ctx, projectId);
  await ctx.db.update(projects).set({ feeRial: parseRial(fee, 'حق‌الزحمه', true) }).where(and(eq(projects.id, projectId), eq(projects.tenantId, tenantOf(ctx))));
}

export async function addPayment(ctx: Ctx, projectId: string, input: { amount: unknown; date: unknown; method?: unknown; note?: unknown }) {
  need(ctx, 'finance.manage'); await projectOf(ctx, projectId);
  const amount = parseRial(input.amount, 'مبلغ دریافتی')!;
  const date = normalizeJalali(String(input.date ?? '')); if (!date) throw invalid('تاریخ دریافت (شمسی) معتبر نیست');
  await ctx.db.insert(payments).values({ tenantId: tenantOf(ctx), projectId, amountRial: amount, paidDate: date, method: str(input.method, 'روش پرداخت', 60, false), note: str(input.note, 'توضیح', 300, false) });
}

export async function deletePayment(ctx: Ctx, id: string) {
  need(ctx, 'finance.manage');
  const t = tenantOf(ctx);
  one(await ctx.db.select().from(payments).where(and(eq(payments.id, id), eq(payments.tenantId, t))), 'مورد پیدا نشد');
  await ctx.db.delete(payments).where(and(eq(payments.id, id), eq(payments.tenantId, t)));
}

export async function projectFinance(ctx: Ctx, projectId: string) {
  need(ctx, 'finance.manage'); const p = await projectOf(ctx, projectId);
  const list = (await ctx.db.select().from(payments).where(and(eq(payments.projectId, projectId), eq(payments.tenantId, tenantOf(ctx)))))
    .sort((a, b) => b.paidDate.localeCompare(a.paidDate) || b.createdAt.getTime() - a.createdAt.getTime());
  const received = list.reduce((s, x) => s + x.amountRial, 0);
  const cf = (await contractFees(ctx)).get(projectId); const fee = cf ?? p.feeRial;
  return { fee, feeFromContracts: cf !== undefined, received, balance: fee === null ? null : fee - received, payments: list };
}

/** یک ردیف برای هر پروژه‌ی موسسه (فقط مدیر موسسه). */
export async function financeRows(ctx: Ctx) {
  need(ctx, 'finance.manage');
  const t = tenantOf(ctx);
  const paid = new Map<string, number>();
  for (const x of (await ctx.db.select().from(payments).where(eq(payments.tenantId, t)))) paid.set(x.projectId, (paid.get(x.projectId) ?? 0) + x.amountRial);
  const cf = await contractFees(ctx);
  const fees = new Map((await ctx.db.select({ id: projects.id, f: projects.feeRial }).from(projects).where(eq(projects.tenantId, t))).map((x) => [x.id, cf.get(x.id) ?? x.f] as const));
  return (await listProjects(ctx)).map((p) => { const fee = fees.get(p.id) ?? null, received = paid.get(p.id) ?? 0;
    return { projectId: p.id, project: p.title, year: p.year, customerId: p.customerId, customer: p.customerName, fee, received, balance: fee === null ? null : fee - received }; });
}

/** خلاصه‌ی مالی برای داشبورد: جمع قرارداد/دریافتی/مانده، بدهکارترین مشتریان و دریافتی ماهانه‌ی سال جاری. */
export async function financeSummary(ctx: Ctx) {
  const rows = await financeRows(ctx);
  const t = tenantOf(ctx);
  const today = todayOf(ctx); const jy = parseJalali(today)?.y ?? 0, jm = parseJalali(today)?.m ?? 1;
  const all = await ctx.db.select().from(payments).where(eq(payments.tenantId, t));
  const monthly = Array.from({ length: 12 }, () => 0);
  for (const x of all) { const d = parseJalali(x.paidDate); if (d && d.y === jy) monthly[d.m - 1] += x.amountRial; }
  const withFee = rows.filter((r) => r.fee !== null);
  const debt = new Map<string, { customer: string; balance: number; projects: number }>();
  for (const r of withFee) if ((r.balance ?? 0) > 0) { const c = debt.get(r.customerId) ?? { customer: r.customer, balance: 0, projects: 0 }; c.balance += r.balance!; c.projects++; debt.set(r.customerId, c); }
  return {
    year: jy, month: jm, configured: withFee.length, total: rows.length,
    contracted: withFee.reduce((s, r) => s + (r.fee ?? 0), 0), received: rows.reduce((s, r) => s + r.received, 0),
    receivable: withFee.reduce((s, r) => s + Math.max(0, r.balance ?? 0), 0),
    thisMonth: monthly[jm - 1], thisYear: monthly.reduce((a, b) => a + b, 0), monthly,
    debtors: [...debt.values()].sort((a, b) => b.balance - a.balance).slice(0, 6),
  };
}
void notFound;
