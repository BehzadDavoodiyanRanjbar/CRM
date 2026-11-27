/** تراز مالیاتی (عملکرد) از روی تراز آزمایشی بارگذاری‌شده‌ی پروژه. مشاهده: fs.view — ساخت/ویرایش/حذف: fs.manage. */
import { randomUUID } from 'node:crypto';
import { and, asc, desc, eq } from 'drizzle-orm';
import { schema } from '@/db';
import { parseNumber } from '../fin-import';
import { ACC_TYPES, computeTax, parseData, type AccType, type AdjDir, type ManualAdj, type TaxData, type TaxParams, type TaxResult } from '../tax/engine';
import { type Ctx, invalid, need, notFound, one, str, tenantOf } from './core';
import { loadProject } from './crm';

const { taxBalances, finStatements, finLines } = schema;
export const DEFAULT_RATE_PCT = 25;

export interface TaxInput { statementId?: unknown; title?: unknown; year?: unknown; ratePct?: unknown; lossCarried?: unknown; withheld?: unknown; taxDepreciation?: unknown }

const money = (v: unknown, label: string, allowNull = false): number | null => {
  if (v === undefined || v === null || String(v).trim() === '') { if (allowNull) return null; return 0; }
  const n = parseNumber(v); if (n === null || n < 0 || n > 1e15) throw invalid(`${label} معتبر نیست`); return n;
};
const rateBp = (v: unknown): number => {
  if (v === undefined || v === null || String(v).trim() === '') return DEFAULT_RATE_PCT * 100;
  const n = Number(String(v).replace(/٫/g, '.').replace(/[٬,\s]/g, '').replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d))));
  if (!Number.isFinite(n) || n <= 0 || n > 100) throw invalid('نرخ مالیات باید عددی بین صفر و ۱۰۰ باشد');
  return Math.round(n * 100);
};

export async function listTbStatements(ctx: Ctx, projectId: string) {
  need(ctx, 'fs.view'); const t = tenantOf(ctx); await loadProject(ctx, projectId);
  return (await ctx.db.select().from(finStatements).where(and(eq(finStatements.tenantId, t), eq(finStatements.projectId, projectId), eq(finStatements.kind, 'TRIAL_BALANCE'))).orderBy(desc(finStatements.periodEnd), desc(finStatements.createdAt)))
    .map((s) => ({ id: s.id, periodEnd: s.periodEnd, periodLabel: s.periodLabel, fileName: s.fileName, rowCount: s.rowCount }));
}

export async function createTaxBalance(ctx: Ctx, projectId: string, input: TaxInput) {
  need(ctx, 'fs.manage'); const t = tenantOf(ctx); const { project } = await loadProject(ctx, projectId);
  const sid = String(input.statementId ?? ''); if (!sid) throw invalid('یک تراز آزمایشی انتخاب کنید');
  const st = (await ctx.db.select().from(finStatements).where(and(eq(finStatements.id, sid), eq(finStatements.tenantId, t), eq(finStatements.projectId, projectId), eq(finStatements.kind, 'TRIAL_BALANCE'))))[0];
  if (!st) throw invalid('تراز آزمایشی انتخاب‌شده در این پروژه پیدا نشد؛ ابتدا آن را در «صورت‌های مالی» بارگذاری کنید');
  const year = Number(input.year ?? project.year); if (!Number.isInteger(year) || year < 1380 || year > 1500) throw invalid('سال شمسی معتبر نیست');
  const title = str(input.title, 'عنوان', 200, false) ?? `تراز مالیاتی عملکرد ${year}`;
  const row = (await ctx.db.insert(taxBalances).output().values({ tenantId: t, projectId, statementId: st.id, title, year, rateBp: rateBp(input.ratePct), lossCarried: money(input.lossCarried, 'زیان انتقالی')!, withheld: money(input.withheld, 'کسورات')!, taxDepreciation: money(input.taxDepreciation, 'استهلاک مالیاتی', true), dataJson: '{}', createdById: ctx.userId }))[0];
  return { id: row.id };
}

export async function listTaxBalances(ctx: Ctx, projectId: string) {
  need(ctx, 'fs.view'); const t = tenantOf(ctx); await loadProject(ctx, projectId);
  return (await ctx.db.select().from(taxBalances).where(and(eq(taxBalances.tenantId, t), eq(taxBalances.projectId, projectId))).orderBy(desc(taxBalances.createdAt)))
    .map((r) => ({ id: r.id, title: r.title, year: r.year, createdAt: r.createdAt }));
}

async function loadRun(ctx: Ctx, projectId: string, id: string) {
  need(ctx, 'fs.view'); const t = tenantOf(ctx); const pr = await loadProject(ctx, projectId);
  const run = one(await ctx.db.select().from(taxBalances).where(and(eq(taxBalances.id, id), eq(taxBalances.projectId, projectId), eq(taxBalances.tenantId, t))), 'تراز مالیاتی پیدا نشد');
  return { run, t, pr };
}
const paramsOf = (r: typeof taxBalances.$inferSelect): TaxParams => ({ rateBp: r.rateBp, lossCarried: Number(r.lossCarried), withheld: Number(r.withheld), taxDepreciation: r.taxDepreciation === null ? null : Number(r.taxDepreciation) });

export async function taxBalanceResult(ctx: Ctx, projectId: string, id: string): Promise<{ title: string; year: number; customer: string; projectName: string; statement: { id: string; periodEnd: string; fileName: string } | null; createdAt: Date; result: TaxResult; data: TaxData }> {
  const { run, t, pr } = await loadRun(ctx, projectId, id);
  const st = (await ctx.db.select().from(finStatements).where(and(eq(finStatements.id, run.statementId), eq(finStatements.tenantId, t))))[0];
  const lines = st ? await ctx.db.select().from(finLines).where(and(eq(finLines.statementId, st.id), eq(finLines.tenantId, t))).orderBy(asc(finLines.rowNo)) : [];
  const data = parseData(run.dataJson);
  const result = computeTax(lines.map((l) => ({ id: l.id, code: l.code, name: l.name, debit: l.debit === null ? null : Number(l.debit), credit: l.credit === null ? null : Number(l.credit), amount: Number(l.amount) })), data, paramsOf(run));
  if (!st) result.warnings.unshift('تراز آزمایشی این محاسبه حذف شده است؛ یک محاسبه‌ی تازه بسازید.');
  return { title: run.title, year: run.year, customer: pr.customer.name, projectName: pr.project.title, statement: st ? { id: st.id, periodEnd: st.periodEnd, fileName: st.fileName } : null, createdAt: run.createdAt, result, data };
}

export async function updateTaxParams(ctx: Ctx, projectId: string, id: string, input: TaxInput) {
  need(ctx, 'fs.manage'); const { run, t } = await loadRun(ctx, projectId, id);
  const title = str(input.title, 'عنوان', 200, false) ?? run.title;
  await ctx.db.update(taxBalances).set({ title, rateBp: rateBp(input.ratePct), lossCarried: money(input.lossCarried, 'زیان انتقالی')!, withheld: money(input.withheld, 'کسورات')!, taxDepreciation: money(input.taxDepreciation, 'استهلاک مالیاتی', true) })
    .where(and(eq(taxBalances.id, run.id), eq(taxBalances.tenantId, t)));
}

async function saveData(ctx: Ctx, runId: string, t: string, data: TaxData) {
  const json = JSON.stringify(data); if (json.length > 400_000) throw invalid('حجم تنظیمات بیش از حد مجاز است');
  await ctx.db.update(taxBalances).set({ dataJson: json }).where(and(eq(taxBalances.id, runId), eq(taxBalances.tenantId, t)));
}

/** ذخیره‌ی نوع حساب‌ها: فقط تفاوت با تشخیص خودکار نگه داشته می‌شود. types = {lineId: type}. */
export async function saveClassification(ctx: Ctx, projectId: string, id: string, types: Record<string, string>) {
  need(ctx, 'fs.manage'); const { run, t } = await loadRun(ctx, projectId, id);
  const valid = new Set((await ctx.db.select({ id: finLines.id }).from(finLines).where(and(eq(finLines.statementId, run.statementId), eq(finLines.tenantId, t)))).map((x) => x.id));
  const data = parseData(run.dataJson); const cur = await taxBalanceResult(ctx, projectId, id);
  const autoOf = new Map(cur.result.lines.map((l) => [l.id, l.auto]));
  const next: Record<string, AccType> = { ...data.types };
  for (const [lid, ty] of Object.entries(types)) {
    if (!valid.has(lid)) continue; if (!(ACC_TYPES as readonly string[]).includes(ty)) throw invalid('نوع حساب معتبر نیست');
    if (ty === autoOf.get(lid)) delete next[lid]; else next[lid] = ty as AccType;
  }
  await saveData(ctx, run.id, t, { ...data, types: next });
}

export async function saveAutoAdjustments(ctx: Ctx, projectId: string, id: string, items: { key: string; on: boolean; pct?: unknown }[]) {
  need(ctx, 'fs.manage'); const { run, t } = await loadRun(ctx, projectId, id);
  const cur = await taxBalanceResult(ctx, projectId, id); const keys = new Set(cur.result.adjustments.filter((a) => !a.manual).map((a) => a.key));
  const data = parseData(run.dataJson); const auto = { ...data.auto };
  for (const it of items) {
    if (!keys.has(it.key)) continue;
    let pct: number | undefined;
    if (it.pct !== undefined && String(it.pct).trim() !== '') { const n = Number(String(it.pct).replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))); if (!Number.isFinite(n) || n < 0 || n > 100) throw invalid('درصد باید بین ۰ تا ۱۰۰ باشد'); pct = n; }
    auto[it.key] = { on: it.on, ...(pct === undefined ? {} : { pct }) };
  }
  await saveData(ctx, run.id, t, { ...data, auto });
}

export async function addManualAdjustment(ctx: Ctx, projectId: string, id: string, input: { label?: unknown; dir?: unknown; amount?: unknown; note?: unknown }) {
  need(ctx, 'fs.manage'); const { run, t } = await loadRun(ctx, projectId, id);
  const label = str(input.label, 'شرح تعدیل', 200)!; const dir = input.dir === 'SUB' ? 'SUB' : input.dir === 'ADD' ? 'ADD' : null; if (!dir) throw invalid('نوع تعدیل (افزایش یا کاهش) را انتخاب کنید');
  const amount = money(input.amount, 'مبلغ')!; if (amount <= 0) throw invalid('مبلغ باید بیشتر از صفر باشد');
  const data = parseData(run.dataJson); if (data.manual.length >= 100) throw invalid('حداکثر ۱۰۰ تعدیل دستی مجاز است');
  const m: ManualAdj = { id: randomUUID().slice(0, 8), label, dir: dir as AdjDir, amount, ...(str(input.note, 'توضیح', 300, false) ? { note: str(input.note, 'توضیح', 300, false)! } : {}) };
  await saveData(ctx, run.id, t, { ...data, manual: [...data.manual, m] });
}

export async function removeManualAdjustment(ctx: Ctx, projectId: string, id: string, manualId: string) {
  need(ctx, 'fs.manage'); const { run, t } = await loadRun(ctx, projectId, id);
  const data = parseData(run.dataJson); if (!data.manual.some((m) => m.id === manualId)) throw notFound('تعدیل پیدا نشد');
  await saveData(ctx, run.id, t, { ...data, manual: data.manual.filter((m) => m.id !== manualId) });
}

export async function deleteTaxBalance(ctx: Ctx, projectId: string, id: string) {
  need(ctx, 'fs.manage'); const { run, t } = await loadRun(ctx, projectId, id);
  await ctx.db.delete(taxBalances).where(and(eq(taxBalances.id, run.id), eq(taxBalances.tenantId, t)));
}
