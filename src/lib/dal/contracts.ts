import { and, eq, sql } from 'drizzle-orm';
import { schema } from '@/db';
import { compareJalali, jalaliToDayNumber, normalizeJalali, parseJalali } from '../jalali';
import { filePath, storeFile } from '../files';
import { type Ctx, invalid, need, notFound, one, str, tenantOf, todayOf } from './core';
import { parseRial } from './finance';

const { contracts, counters, customers, projects, dossiers } = schema;
export const CONTRACT_STATUSES = ['ACTIVE', 'ENDED', 'CANCELLED'] as const;
export type ContractStatus = (typeof CONTRACT_STATUSES)[number];
export const CONTRACT_STATUS_LABELS: Record<ContractStatus, string> = { ACTIVE: 'فعال', ENDED: 'پایان‌یافته', CANCELLED: 'لغوشده' };

export interface ContractInput { customerId: string; projectId?: string | null; title: unknown; startDate: unknown; endDate?: unknown; amount?: unknown; status?: unknown; notes?: unknown }

async function check(ctx: Ctx, input: ContractInput) {
  const t = tenantOf(ctx);
  one(await ctx.db.select().from(customers).where(and(eq(customers.id, input.customerId), eq(customers.tenantId, t))), 'مشتری پیدا نشد');
  let projectId: string | null = null;
  if (input.projectId) {
    const r = one(await ctx.db.select({ p: projects.id, c: dossiers.customerId }).from(projects).innerJoin(dossiers, eq(dossiers.id, projects.dossierId)).where(and(eq(projects.id, input.projectId), eq(projects.tenantId, t))), 'پروژه پیدا نشد');
    if (r.c !== input.customerId) throw invalid('این پروژه متعلق به مشتری انتخاب‌شده نیست');
    projectId = r.p;
  }
  const startDate = normalizeJalali(String(input.startDate ?? '')); if (!startDate) throw invalid('تاریخ شروع (شمسی) معتبر نیست');
  const endRaw = String(input.endDate ?? '').trim();
  const endDate = endRaw ? normalizeJalali(endRaw) : null; if (endRaw && !endDate) throw invalid('تاریخ پایان (شمسی) معتبر نیست');
  if (endDate && compareJalali(endDate, startDate) < 0) throw invalid('تاریخ پایان قبل از تاریخ شروع است');
  const status = String(input.status ?? 'ACTIVE'); if (!(CONTRACT_STATUSES as readonly string[]).includes(status)) throw invalid('وضعیت قرارداد معتبر نیست');
  return { projectId, startDate, endDate, status, title: str(input.title, 'موضوع قرارداد', 300)!, amountRial: parseRial(input.amount, 'مبلغ قرارداد', true), notes: str(input.notes, 'توضیحات', 1000, false) };
}

/** شماره‌ی خودکار و پیاپی قرارداد: «ق-<سال جلالی>-<ترتیب سه‌رقمی>»، مثلاً ق-1405-001. ترتیب هر سال از ۱ شروع می‌شود، دستی نیست و شماره‌ی حذف‌شده دوباره استفاده نمی‌شود. */
export async function nextContractNumber(ctx: Ctx): Promise<string> {
  const t = tenantOf(ctx); const y = parseJalali(todayOf(ctx))?.y ?? 0; const key = `contract:${y}`;
  // بدون onConflict (SQL Server ندارد): ابتدا افزایش، اگر ردیفی نبود درج. داخل تراکنش و با قفل ردیف تا دو درخواست هم‌زمان شماره‌ی تکراری نگیرند.
  const value = await ctx.db.transaction(async (tx) => {
    const up = await tx.update(counters).set({ value: sql`${counters.value} + 1` }).where(and(eq(counters.tenantId, t), eq(counters.key, key))).output();
    if (up.length) return up[0].value;
    await tx.insert(counters).values({ tenantId: t, key, value: 1 });
    return 1;
  });
  const row = { value };
  return `ق-${y}-${String(row.value).padStart(3, '0')}`;
}

export async function createContract(ctx: Ctx, input: ContractInput, file?: { name: string; bytes: Buffer; mime?: string | null } | null) {
  need(ctx, 'finance.manage');
  const v = await check(ctx, input);
  const t = tenantOf(ctx);
  const f = file && file.bytes.length ? storeFile(t, 'contracts', file.name, file.bytes) : null;
  return (await ctx.db.insert(contracts).output().values({ tenantId: t, number: await nextContractNumber(ctx), customerId: input.customerId, ...v, fileName: f?.originalName ?? null, fileStored: f?.storedName ?? null, fileSize: f?.size ?? null, fileMime: file?.mime ?? null }))[0].id;
}

export async function updateContract(ctx: Ctx, id: string, input: ContractInput, file?: { name: string; bytes: Buffer; mime?: string | null } | null) {
  need(ctx, 'finance.manage');
  const t = tenantOf(ctx);
  one(await ctx.db.select().from(contracts).where(and(eq(contracts.id, id), eq(contracts.tenantId, t))), 'قرارداد پیدا نشد');
  const v = await check(ctx, input); // شماره‌ی قرارداد بعد از ثبت قابل تغییر نیست
  const f = file && file.bytes.length ? storeFile(t, 'contracts', file.name, file.bytes) : null;
  await ctx.db.update(contracts).set({ ...v, customerId: input.customerId, ...(f ? { fileName: f.originalName, fileStored: f.storedName, fileSize: f.size, fileMime: file?.mime ?? null } : {}) }).where(and(eq(contracts.id, id), eq(contracts.tenantId, t)));
}

export async function deleteContract(ctx: Ctx, id: string) {
  need(ctx, 'finance.manage');
  const t = tenantOf(ctx);
  one(await ctx.db.select().from(contracts).where(and(eq(contracts.id, id), eq(contracts.tenantId, t))), 'قرارداد پیدا نشد');
  await ctx.db.update(schema.invoices).set({ contractId: null }).where(and(eq(schema.invoices.contractId, id), eq(schema.invoices.tenantId, t)));
  await ctx.db.delete(contracts).where(and(eq(contracts.id, id), eq(contracts.tenantId, t)));
}

/** days left to the end date (negative = expired); null without an end date. */
export function daysLeft(end: string | null, today: string): number | null {
  const e = parseJalali(end), t = parseJalali(today);
  return e && t ? jalaliToDayNumber(e) - jalaliToDayNumber(t) : null;
}

export async function listContracts(ctx: Ctx, filter: { customerId?: string; projectId?: string } = {}) {
  need(ctx, 'finance.manage');
  const t = tenantOf(ctx); const today = todayOf(ctx);
  return (await ctx.db.select({ c: contracts, cust: customers.name, proj: projects.title, year: projects.year }).from(contracts)
      .innerJoin(customers, eq(customers.id, contracts.customerId)).leftJoin(projects, eq(projects.id, contracts.projectId)).where(eq(contracts.tenantId, t)))
    .filter((r) => (!filter.customerId || r.c.customerId === filter.customerId) && (!filter.projectId || r.c.projectId === filter.projectId))
    .map((r) => ({ id: r.c.id, number: r.c.number, title: r.c.title, customerId: r.c.customerId, customer: r.cust, projectId: r.c.projectId, project: r.proj, projectYear: r.year, startDate: r.c.startDate, endDate: r.c.endDate,
      amount: r.c.amountRial, status: r.c.status as ContractStatus, notes: r.c.notes, fileName: r.c.fileName, daysLeft: r.c.status === 'ACTIVE' ? daysLeft(r.c.endDate, today) : null }));
}

export async function getContract(ctx: Ctx, id: string) {
  const c = (await listContracts(ctx)).find((x) => x.id === id);
  if (!c) throw notFound('قرارداد پیدا نشد');
  return c;
}

export async function getContractFile(ctx: Ctx, id: string) {
  need(ctx, 'finance.manage');
  const t = tenantOf(ctx);
  const c = one(await ctx.db.select().from(contracts).where(and(eq(contracts.id, id), eq(contracts.tenantId, t))), 'قرارداد پیدا نشد');
  if (!c.fileStored) throw notFound('فایلی برای این قرارداد ثبت نشده است');
  return { path: filePath(t, 'contracts', c.fileStored), name: c.fileName ?? 'contract' };
}
