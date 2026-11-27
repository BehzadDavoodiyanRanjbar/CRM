import crypto from 'node:crypto';
import { and, asc, desc, eq, inArray } from 'drizzle-orm';
import type { Db } from '@/db';
import { schema } from '@/db';
import { checkStatement } from '../assistant';
import { compareLines, parseFinancialFile } from '../fin-import';
import { normalizeJalali } from '../jalali';
import { filePath, storeFile } from '../files';
import { type Ctx, pmap, invalid, need, notFound, one, str, tenantOf } from './core';
import { loadProject } from './crm';
import { clientScope } from './portal';

const { finStatements, finLines, finRemarks, projects, dossiers, checklistItems, checklists, users, uploadLinks, customers, tenants } = schema;

export const FIN_KINDS = ['TRIAL_BALANCE', 'BALANCE_SHEET', 'INCOME', 'CASH_FLOW', 'OTHER'] as const;
export type FinKind = (typeof FIN_KINDS)[number];
export const FIN_KIND_LABELS: Record<FinKind, string> = { TRIAL_BALANCE: 'تراز آزمایشی', BALANCE_SHEET: 'ترازنامه', INCOME: 'صورت سود و زیان', CASH_FLOW: 'صورت جریان وجوه نقد', OTHER: 'سایر' };
export const FIN_SOFTWARES = ['هلو', 'سپیدار سیستم', 'همکاران سیستم', 'رایان', 'تدبیرپرداز', 'سایر'] as const;

export interface UploadInput { kind: unknown; periodEnd: unknown; periodLabel?: unknown; software?: unknown; note?: unknown }
type FileIn = { name: string; bytes: Buffer };

function checkInput(i: UploadInput) {
  const kind = String(i.kind ?? ''); if (!(FIN_KINDS as readonly string[]).includes(kind)) throw invalid('نوع صورت مالی معتبر نیست');
  const periodEnd = normalizeJalali(String(i.periodEnd ?? '')); if (!periodEnd) throw invalid('پایان دوره (تاریخ شمسی) معتبر نیست');
  return { kind: kind as FinKind, periodEnd, periodLabel: str(i.periodLabel, 'عنوان دوره', 100, false), software: str(i.software, 'نرم‌افزار', 60, false), note: str(i.note, 'توضیح', 500, false) };
}

async function insertStatement(ctx: Ctx, t: string, projectId: string, input: UploadInput, file: FileIn, byClient: boolean) {
  const v = checkInput(input);
  if (!file.bytes.length) throw invalid('فایل انتخاب نشده یا خالی است');
  let parsed; try { parsed = await parseFinancialFile(file.bytes, file.name); } catch (e) { throw invalid(e instanceof Error ? e.message : 'خواندن فایل ناموفق بود'); }
  const f = storeFile(t, 'financials', file.name, file.bytes);
  const id = await ctx.db.transaction(async (tx) => {
      const st = (await tx.insert(finStatements).output().values({ tenantId: t, projectId, ...v, fileName: f.originalName, fileStored: f.storedName, fileSize: f.size, rowCount: parsed.rows.length, totalDebit: parsed.totalDebit, totalCredit: parsed.totalCredit, uploadedById: ctx.userId, uploadedByClient: byClient }))[0];
      for (let i = 0; i < parsed.rows.length; i += 150) await tx.insert(finLines).values(parsed.rows.slice(i, i + 150).map((r, k) => ({ tenantId: t, statementId: st.id, rowNo: i + k + 1, code: r.code, name: r.name, debit: r.debit, credit: r.credit, amount: r.amount })));
      return st.id;
    });
  // کنترل خودکار دستیار (قاعده‌محور)
  const proj = (await ctx.db.select({ year: projects.year }).from(projects).where(and(eq(projects.id, projectId), eq(projects.tenantId, t))))[0];
  const same = (await ctx.db.select({ id: finStatements.id }).from(finStatements).where(and(eq(finStatements.tenantId, t), eq(finStatements.projectId, projectId), eq(finStatements.kind, v.kind), eq(finStatements.periodEnd, v.periodEnd)))).filter((x) => x.id !== id).length;
  const findings = checkStatement({ kind: v.kind, periodEnd: v.periodEnd, projectYear: proj?.year ?? 0, rowCount: parsed.rows.length, totalDebit: parsed.totalDebit, totalCredit: parsed.totalCredit, lines: parsed.rows, otherSamePeriod: same });
  return { id, rows: parsed.rows.length, warnings: [...parsed.warnings, ...findings.filter((f) => f.level !== 'INFO').map((f) => f.message)], findings };
}

/** کنترل‌های خودکار یک صورت مالی (برای نمایش در صفحه‌ی صورت). */
export async function statementChecks(ctx: Ctx, statementId: string) {
  const { s, t } = await loadStatement(ctx, statementId);
  const proj = (await ctx.db.select({ year: projects.year }).from(projects).where(and(eq(projects.id, s.projectId), eq(projects.tenantId, t))))[0];
  const lines = await ctx.db.select({ code: finLines.code, name: finLines.name, debit: finLines.debit, credit: finLines.credit }).from(finLines).where(and(eq(finLines.statementId, statementId), eq(finLines.tenantId, t)));
  const same = (await ctx.db.select({ id: finStatements.id }).from(finStatements).where(and(eq(finStatements.tenantId, t), eq(finStatements.projectId, s.projectId), eq(finStatements.kind, s.kind), eq(finStatements.periodEnd, s.periodEnd)))).filter((x) => x.id !== statementId).length;
  return checkStatement({ kind: s.kind, periodEnd: s.periodEnd, projectYear: proj?.year ?? 0, rowCount: s.rowCount, totalDebit: s.totalDebit, totalCredit: s.totalCredit, lines, otherSamePeriod: same });
}

/** بارگذاری توسط کاربر موسسه برای پروژه‌ای که به آن دسترسی دارد. */
export async function uploadStatement(ctx: Ctx, projectId: string, input: UploadInput, file: FileIn) {
  need(ctx, 'fs.upload'); const t = tenantOf(ctx); await loadProject(ctx, projectId);
  return await insertStatement(ctx, t, projectId, input, file, false);
}

/** بارگذاری توسط خود مشتری از پورتال (فقط برای پروژه‌های مشتری خودش). */
export async function clientUploadStatement(ctx: Ctx, projectId: string, input: UploadInput, file: FileIn) {
  const { t, customerId } = await clientScope(ctx);
  const ok = (await ctx.db.select({ id: projects.id }).from(projects).innerJoin(dossiers, eq(dossiers.id, projects.dossierId)).where(and(eq(projects.id, projectId), eq(projects.tenantId, t), eq(dossiers.customerId, customerId))))[0];
  if (!ok) throw notFound('پروژه پیدا نشد');
  return await insertStatement(ctx, t, projectId, input, file, true);
}

const toRow = (s: typeof finStatements.$inferSelect) => ({ id: s.id, projectId: s.projectId, kind: s.kind as FinKind, kindLabel: FIN_KIND_LABELS[s.kind as FinKind] ?? s.kind, periodEnd: s.periodEnd, periodLabel: s.periodLabel, software: s.software, fileName: s.fileName, rowCount: s.rowCount,
  totalDebit: s.totalDebit, totalCredit: s.totalCredit, balanced: s.totalDebit === null || s.totalCredit === null ? null : s.totalDebit === s.totalCredit, byClient: s.uploadedByClient, note: s.note, createdAt: s.createdAt });
export type StatementRow = ReturnType<typeof toRow>;

export async function listStatements(ctx: Ctx, projectId: string) {
  need(ctx, 'fs.view'); const t = tenantOf(ctx); await loadProject(ctx, projectId);
  const rows = await ctx.db.select().from(finStatements).where(and(eq(finStatements.tenantId, t), eq(finStatements.projectId, projectId))).orderBy(desc(finStatements.periodEnd), desc(finStatements.createdAt));
  const open = new Map<string, number>();
  for (const r of (await ctx.db.select({ s: finRemarks.statementId, st: finRemarks.status }).from(finRemarks).where(and(eq(finRemarks.tenantId, t), inArray(finRemarks.statementId, rows.map((x) => x.id)))))) if (r.st === 'OPEN') open.set(r.s, (open.get(r.s) ?? 0) + 1);
  return rows.map((s) => ({ ...toRow(s), openRemarks: open.get(s.id) ?? 0 }));
}

/** فهرست صورت‌های بارگذاری‌شده‌ی مشتری در پورتال (بدون ایرادهای بررسی‌کننده). */
export async function clientListStatements(ctx: Ctx, projectId: string) {
  const { t, customerId } = await clientScope(ctx);
  const ok = (await ctx.db.select({ id: projects.id }).from(projects).innerJoin(dossiers, eq(dossiers.id, projects.dossierId)).where(and(eq(projects.id, projectId), eq(projects.tenantId, t), eq(dossiers.customerId, customerId))))[0];
  if (!ok) throw notFound('پروژه پیدا نشد');
  return (await ctx.db.select().from(finStatements).where(and(eq(finStatements.tenantId, t), eq(finStatements.projectId, projectId))).orderBy(desc(finStatements.periodEnd))).map(toRow);
}

async function loadStatement(ctx: Ctx, id: string) {
  need(ctx, 'fs.view'); const t = tenantOf(ctx);
  const s = one(await ctx.db.select().from(finStatements).where(and(eq(finStatements.id, id), eq(finStatements.tenantId, t))), 'صورت مالی پیدا نشد');
  const info = await loadProject(ctx, s.projectId); // دسترسی به پروژه: مدیر یا عضو تیم
  return { s, t, info };
}

/** یک صورت با ردیف‌ها؛ با compareId با صورت هم‌نوع دوره‌ی دیگر مقایسه می‌شود. */
export async function getStatement(ctx: Ctx, id: string, compareId?: string | null) {
  const { s, t, info } = await loadStatement(ctx, id);
  const lines = await ctx.db.select().from(finLines).where(and(eq(finLines.statementId, id), eq(finLines.tenantId, t))).orderBy(asc(finLines.rowNo));
  const sameKind = (await ctx.db.select().from(finStatements).where(and(eq(finStatements.tenantId, t), eq(finStatements.kind, s.kind))))
    .filter((x) => x.id !== id && x.periodEnd !== s.periodEnd);
  const custOf = new Map((await ctx.db.select({ id: projects.id, c: dossiers.customerId }).from(projects).innerJoin(dossiers, eq(dossiers.id, projects.dossierId)).where(eq(projects.tenantId, t))).map((r) => [r.id, r.c]));
  const siblings = sameKind.filter((x) => custOf.get(x.projectId) === info.customer.id).map((x) => toRow(x)).sort((a, b) => b.periodEnd.localeCompare(a.periodEnd));
  let cmp: { statement: StatementRow; rows: ReturnType<typeof compareLines> } | null = null;
  if (compareId) {
    const other = siblings.find((x) => x.id === compareId); if (!other) throw notFound('صورت مقایسه پیدا نشد');
    const ol = await ctx.db.select().from(finLines).where(and(eq(finLines.statementId, compareId), eq(finLines.tenantId, t)));
    cmp = { statement: other, rows: compareLines(lines, ol) };
  }
  return { statement: toRow(s), project: info.project, customer: info.customer, lines, siblings, compare: cmp };
}

export async function listRemarks(ctx: Ctx, statementId: string) {
  const { t } = await loadStatement(ctx, statementId);
  return (await ctx.db.select({ r: finRemarks, author: users.fullName, itemTitle: checklistItems.title, itemCode: checklistItems.code, lineName: finLines.name, lineCode: finLines.code }).from(finRemarks)
      .innerJoin(users, eq(users.id, finRemarks.authorId)).leftJoin(checklistItems, eq(checklistItems.id, finRemarks.itemId)).leftJoin(finLines, eq(finLines.id, finRemarks.lineId))
      .where(and(eq(finRemarks.statementId, statementId), eq(finRemarks.tenantId, t))).orderBy(asc(finRemarks.createdAt)))
    .map((x) => ({ id: x.r.id, text: x.r.text, status: x.r.status as 'OPEN' | 'RESOLVED', author: x.author, lineId: x.r.lineId, lineLabel: x.lineName ? `${x.lineCode ? x.lineCode + ' ' : ''}${x.lineName}` : null, itemId: x.r.itemId, itemLabel: x.itemTitle ? `${x.itemCode ? x.itemCode + ' — ' : ''}${x.itemTitle}` : null, createdAt: x.r.createdAt }));
}

/** آیتم‌های چک‌لیست پروژه، برای اتصال ایراد به آیتم. */
export async function projectItemOptions(ctx: Ctx, projectId: string) {
  need(ctx, 'fs.view'); const t = tenantOf(ctx); await loadProject(ctx, projectId);
  return await ctx.db.select({ id: checklistItems.id, code: checklistItems.code, title: checklistItems.title }).from(checklistItems).innerJoin(checklists, eq(checklists.id, checklistItems.checklistId))
      .where(and(eq(checklists.projectId, projectId), eq(checklists.tenantId, t), eq(checklistItems.tenantId, t))).orderBy(asc(checklistItems.sortOrder));
}

export async function addRemark(ctx: Ctx, statementId: string, input: { lineId?: string | null; itemId?: string | null; text: unknown }) {
  need(ctx, 'fs.remark'); const { s, t } = await loadStatement(ctx, statementId);
  const text = str(input.text, 'متن ایراد', 1000)!;
  let lineId: string | null = null, itemId: string | null = null;
  if (input.lineId) { one(await ctx.db.select().from(finLines).where(and(eq(finLines.id, input.lineId), eq(finLines.statementId, statementId), eq(finLines.tenantId, t))), 'ردیف پیدا نشد'); lineId = input.lineId; }
  if (input.itemId) { if (!(await projectItemOptions(ctx, s.projectId)).some((x) => x.id === input.itemId)) throw invalid('آیتم متعلق به این پروژه نیست'); itemId = input.itemId; }
  return (await ctx.db.insert(finRemarks).output().values({ tenantId: t, statementId, lineId, itemId, text, authorId: ctx.userId }))[0].id;
}

export async function setRemarkStatus(ctx: Ctx, remarkId: string, status: 'OPEN' | 'RESOLVED') {
  need(ctx, 'fs.manage'); const t = tenantOf(ctx);
  const r = one(await ctx.db.select().from(finRemarks).where(and(eq(finRemarks.id, remarkId), eq(finRemarks.tenantId, t))), 'ایراد پیدا نشد');
  await loadStatement(ctx, r.statementId);
  await ctx.db.update(finRemarks).set({ status }).where(and(eq(finRemarks.id, remarkId), eq(finRemarks.tenantId, t)));
}

export async function deleteStatement(ctx: Ctx, id: string) {
  need(ctx, 'fs.manage'); const { t } = await loadStatement(ctx, id);
  await ctx.db.delete(finRemarks).where(and(eq(finRemarks.statementId, id), eq(finRemarks.tenantId, t)));   // پیش از ردیف‌ها (ارجاع بدون حذف خودکار)
  await ctx.db.delete(schema.taxBalances).where(and(eq(schema.taxBalances.statementId, id), eq(schema.taxBalances.tenantId, t)));   // تراز مالیاتیِ وابسته
  await ctx.db.delete(finStatements).where(and(eq(finStatements.id, id), eq(finStatements.tenantId, t)));
}

export async function getStatementFile(ctx: Ctx, id: string) {
  const { s, t } = await loadStatement(ctx, id);
  return { path: filePath(t, 'financials', s.fileStored), name: s.fileName };
}

// ---------- لینک اختصاصی ارسال (بدون ورود) ----------
export const LINK_DAYS = [3, 7, 14, 30] as const;
const linkState = (l: typeof uploadLinks.$inferSelect, now = Date.now()) => (l.revoked ? 'REVOKED' : l.expiresAt < now ? 'EXPIRED' : l.usedCount >= l.maxUses ? 'USED_UP' : 'ACTIVE') as 'ACTIVE' | 'REVOKED' | 'EXPIRED' | 'USED_UP';

export async function createUploadLink(ctx: Ctx, projectId: string, input: { days: unknown; note?: unknown }) {
  need(ctx, 'fs.manage'); const t = tenantOf(ctx); await loadProject(ctx, projectId);
  const days = Number(input.days); if (!(LINK_DAYS as readonly number[]).includes(days)) throw invalid('مدت اعتبار لینک معتبر نیست');
  const token = crypto.randomBytes(24).toString('base64url');
  await ctx.db.insert(uploadLinks).values({ tenantId: t, projectId, token, note: str(input.note, 'توضیح', 200, false), expiresAt: Date.now() + days * 86_400_000, createdById: ctx.userId });
  return token;
}

export async function listUploadLinks(ctx: Ctx, projectId: string) {
  need(ctx, 'fs.view'); const t = tenantOf(ctx); await loadProject(ctx, projectId);
  return (await ctx.db.select().from(uploadLinks).where(and(eq(uploadLinks.tenantId, t), eq(uploadLinks.projectId, projectId))).orderBy(desc(uploadLinks.createdAt)))
    .map((l) => ({ id: l.id, token: l.token, note: l.note, expiresAt: l.expiresAt, used: l.usedCount, max: l.maxUses, state: linkState(l) }));
}

export async function revokeUploadLink(ctx: Ctx, id: string) {
  need(ctx, 'fs.manage'); const t = tenantOf(ctx);
  const l = one(await ctx.db.select().from(uploadLinks).where(and(eq(uploadLinks.id, id), eq(uploadLinks.tenantId, t))), 'لینک پیدا نشد');
  await loadProject(ctx, l.projectId);
  await ctx.db.update(uploadLinks).set({ revoked: true }).where(and(eq(uploadLinks.id, id), eq(uploadLinks.tenantId, t)));
}

async function openLink(db: Db, token: string) {
  const l = (await db.select().from(uploadLinks).where(eq(uploadLinks.token, token)))[0];
  if (!l || linkState(l) !== 'ACTIVE') throw notFound('این لینک معتبر نیست یا منقضی شده است');
  return l;
}

/** اطلاعات نمایش‌داده‌شده در صفحه‌ی عمومی؛ فقط نام موسسه/مشتری/پروژه. */
export async function publicLinkInfo(db: Db, token: string) {
  const l = await openLink(db, token);
  const r = (await db.select({ firm: tenants.name, customer: customers.name, project: projects.title }).from(projects).innerJoin(dossiers, eq(dossiers.id, projects.dossierId)).innerJoin(customers, eq(customers.id, dossiers.customerId)).innerJoin(tenants, eq(tenants.id, projects.tenantId)).where(and(eq(projects.id, l.projectId), eq(projects.tenantId, l.tenantId))))[0];
  if (!r) throw notFound('این لینک معتبر نیست یا منقضی شده است');
  return { ...r, remaining: l.maxUses - l.usedCount };
}

export async function publicLinkUpload(db: Db, token: string, input: UploadInput, file: FileIn) {
  const l = await openLink(db, token);
  const res = await insertStatement({ db, userId: `link:${l.id}`, role: 'CLIENT', tenantId: l.tenantId }, l.tenantId, l.projectId, input, file, true);
  await db.update(uploadLinks).set({ usedCount: l.usedCount + 1 }).where(eq(uploadLinks.id, l.id));
  return res;
}
