import { and, asc, desc, eq } from 'drizzle-orm';
import { schema } from '@/db';
import { parseInvoiceFile } from '../recon/parse';
import { reconcile, type ReconResult } from '../recon/engine';
import { DATASETS, DEFAULT_PARAMS, type Dataset, type InvRow, type Params } from '../recon/types';
import { type Ctx, invalid, need, one, str, tenantOf } from './core';
import { loadProject } from './crm';

const { reconRuns, reconRows } = schema;
const chunk = <T,>(a: T[], n: number) => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, i * n + n));

export interface ReconFileInfo { dataset: Dataset; fileName: string; rows: number; warnings: string[]; columns: Record<string, string | undefined> }
export type FileIn = { dataset: Dataset; name: string; bytes: Buffer };

/** ساخت یک «اجرای مغایرت‌گیری» برای یک پروژه: ورود فایل‌ها (همه‌چیز در یک تراکنش) و ذخیره‌ی ردیف‌ها. */
export async function createReconRun(ctx: Ctx, projectId: string, input: { title?: unknown; year: unknown; quarter: unknown; toleranceRial?: unknown; dateDays?: unknown }, files: FileIn[]) {
  need(ctx, 'fs.upload'); const t = tenantOf(ctx); const { project } = await loadProject(ctx, projectId);
  const year = Number(input.year), quarter = Number(input.quarter);
  if (!Number.isInteger(year) || year < 1380 || year > 1500) throw invalid('سال شمسی معتبر نیست');
  if (![1, 2, 3, 4].includes(quarter)) throw invalid('فصل معتبر نیست');
  const tol = input.toleranceRial === undefined || input.toleranceRial === '' ? DEFAULT_PARAMS.toleranceRial : Number(input.toleranceRial);
  const days = input.dateDays === undefined || input.dateDays === '' ? DEFAULT_PARAMS.dateDays : Number(input.dateDays);
  if (!Number.isFinite(tol) || tol < 0 || tol > 1e9) throw invalid('حد مجاز اختلاف مبلغ معتبر نیست');
  if (!Number.isInteger(days) || days < 0 || days > 120) throw invalid('حد مجاز اختلاف تاریخ (روز) معتبر نیست');
  const used = files.filter((f) => f.bytes.length > 0); if (!used.length) throw invalid('دست‌کم یک فایل گزارش انتخاب کنید');
  const seen = new Set<Dataset>(); const infos: ReconFileInfo[] = []; const all: InvRow[] = [];
  for (const f of used) {
    if (!(DATASETS as readonly string[]).includes(f.dataset)) throw invalid('نوع گزارش معتبر نیست');
    if (seen.has(f.dataset)) throw invalid('برای هر نوع گزارش فقط یک فایل انتخاب کنید');
    seen.add(f.dataset);
    let p; try { p = await parseInvoiceFile(f.bytes, f.name, f.dataset); } catch (e) { throw invalid(`${f.name}: ${e instanceof Error ? e.message : 'خواندن فایل ناموفق بود'}`); }
    infos.push({ dataset: f.dataset, fileName: f.name.slice(0, 200), rows: p.rows.length, warnings: p.warnings, columns: p.columns }); all.push(...p.rows);
  }
  const title = str(input.title, 'عنوان', 200, false) ?? `مغایرت‌گیری ارزش افزوده — فصل ${quarter} سال ${year}`;
  const id = await ctx.db.transaction(async (tx) => {
    const run = (await tx.insert(reconRuns).output().values({ tenantId: t, projectId: project.id, title, year, quarter, toleranceRial: tol, dateDays: days, filesJson: JSON.stringify(infos), createdById: ctx.userId }))[0];
    for (const c of chunk(all, 100)) await tx.insert(reconRows).values(c.map((r) => ({ tenantId: t, runId: run.id, dataset: r.dataset, rowNo: r.rowNo, invoiceNo: r.invoiceNo, taxId: r.taxId, date: r.date, cpId: r.cpId, cpName: r.cpName, net: r.net, vat: r.vat, total: r.total, status: r.status, subject: r.subject, note: r.note, kind: r.kind })));
    return run.id;
  });
  return { id, files: infos };
}

export async function listReconRuns(ctx: Ctx, projectId: string) {
  need(ctx, 'fs.view'); const t = tenantOf(ctx); await loadProject(ctx, projectId);
  const rows = await ctx.db.select().from(reconRuns).where(and(eq(reconRuns.tenantId, t), eq(reconRuns.projectId, projectId))).orderBy(desc(reconRuns.createdAt));
  return rows.map((r) => ({ id: r.id, title: r.title, year: r.year, quarter: r.quarter, createdAt: r.createdAt, files: JSON.parse(r.filesJson) as ReconFileInfo[] }));
}

async function loadRun(ctx: Ctx, projectId: string, runId: string) {
  need(ctx, 'fs.view'); const t = tenantOf(ctx); const pr = await loadProject(ctx, projectId);
  const run = one(await ctx.db.select().from(reconRuns).where(and(eq(reconRuns.id, runId), eq(reconRuns.projectId, projectId), eq(reconRuns.tenantId, t))), 'مغایرت‌گیری پیدا نشد');
  return { run, t, pr };
}

/** اجرای مغایرت‌گیری روی ردیف‌های ذخیره‌شده (قاعده‌محور؛ همیشه یک نتیجه‌ی تکرارپذیر). */
export async function reconRunResult(ctx: Ctx, projectId: string, runId: string): Promise<{ title: string; customer: string; projectName: string; files: ReconFileInfo[]; createdAt: Date; result: ReconResult }> {
  const { run, t, pr } = await loadRun(ctx, projectId, runId);
  const rows = await ctx.db.select().from(reconRows).where(and(eq(reconRows.runId, run.id), eq(reconRows.tenantId, t))).orderBy(asc(reconRows.dataset), asc(reconRows.rowNo));
  const inv: InvRow[] = rows.map((r) => ({ dataset: r.dataset as Dataset, rowNo: r.rowNo, invoiceNo: r.invoiceNo, taxId: r.taxId, date: r.date, cpId: r.cpId, cpName: r.cpName, net: r.net, vat: r.vat, total: r.total, status: r.status, subject: r.subject, note: r.note, kind: r.kind as InvRow['kind'] }));
  const params: Params = { year: run.year, quarter: run.quarter as 1 | 2 | 3 | 4, toleranceRial: Number(run.toleranceRial), dateDays: run.dateDays };
  return { title: run.title, customer: pr.customer.name, projectName: `${pr.project.year}`, files: JSON.parse(run.filesJson) as ReconFileInfo[], createdAt: run.createdAt, result: reconcile(inv, params) };
}

export async function deleteReconRun(ctx: Ctx, projectId: string, runId: string) {
  need(ctx, 'fs.manage'); const { run } = await loadRun(ctx, projectId, runId);
  await ctx.db.delete(reconRuns).where(eq(reconRuns.id, run.id));
}

