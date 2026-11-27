import { and, eq, inArray } from 'drizzle-orm';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { schema } from '@/db';
import type { Db } from '@/db';
import { canApprove, canViewProject } from '../permissions';
import { applyExecutionUpdate, approve, revokeApproval, type ApprovalLevel } from '../engine/execute';
import { aggregate, dashboard, evaluateAll, evaluateItem, type EvaluatedItem } from '../engine/evaluate';
import { inboxFor } from '../engine/assign';
import { buildChecklistWorkbook } from '../engine/export';
import type { EItem } from '../engine/types';
import { type Ctx, pmap, forbidden, invalid, memberships, need, notFound, one, tenantOf, todayOf } from './core';
import { asDalError, itemValues, rowToItem, rowToSection } from './items';
import { loadProject } from './crm';
import { getWeights } from './weights';

const { checklistItems, checklistSections, checklists, projects, dossiers, customers, evidence, itemEvents, users } = schema;

interface ItemCtx { item: EItem; project: typeof projects.$inferSelect; checklistId: string }

/** Loads an item together with its project and enforces who may see it (staff: only their own published items). */
async function loadItem(ctx: Ctx, itemId: string): Promise<ItemCtx> {
  const t = tenantOf(ctx);
  const row = (await ctx.db.select({ i: checklistItems, p: projects }).from(checklistItems)
      .innerJoin(checklists, eq(checklists.id, checklistItems.checklistId))
      .innerJoin(projects, eq(projects.id, checklists.projectId))
      .where(and(eq(checklistItems.id, itemId), eq(checklistItems.tenantId, t), eq(checklists.tenantId, t), eq(projects.tenantId, t))))[0];
  if (!row) throw notFound('آیتم پیدا نشد');
  if (!canViewProject(ctx, row.p, await memberships(ctx))) throw forbidden();
  const item = rowToItem(row.i);
  if (ctx.role === 'STAFF' && !(item.published && item.assigneeId === ctx.userId)) throw forbidden('این آیتم به شما ارجاع نشده است');
  return { item, project: row.p, checklistId: row.i.checklistId };
}

async function log(db: Db, t: string, itemId: string, userId: string, action: string, detail?: string) {
  await db.insert(itemEvents).values({ tenantId: t, itemId, userId, action, detail: detail ?? null });
}

async function save(db: Db, t: string, checklistId: string, next: EItem) {
  await db.update(checklistItems).set({ ...itemValues(next), updatedAt: new Date() })
        .where(and(eq(checklistItems.id, next.id), eq(checklistItems.tenantId, t), eq(checklistItems.checklistId, checklistId)));
}

/** «کارتابل من»: the published items assigned to the caller, with computed status. */
export async function myInbox(ctx: Ctx) {
  need(ctx, 'inbox.view');
  const t = tenantOf(ctx);
  const m = await memberships(ctx);
  const rows = await ctx.db.select({ i: checklistItems, p: projects, d: dossiers, c: customers, s: checklistSections.title }).from(checklistItems)
      .innerJoin(checklists, eq(checklists.id, checklistItems.checklistId))
      .innerJoin(projects, eq(projects.id, checklists.projectId))
      .innerJoin(dossiers, eq(dossiers.id, projects.dossierId))
      .innerJoin(customers, eq(customers.id, dossiers.customerId))
      .innerJoin(checklistSections, eq(checklistSections.id, checklistItems.sectionId))
      .where(and(eq(checklistItems.tenantId, t), eq(checklistItems.assigneeId, ctx.userId), eq(checklistItems.published, true)));
  const today = todayOf(ctx);
  const mine = inboxFor(rows.map((r) => rowToItem(r.i)), ctx.userId);
  const byId = new Map(rows.map((r) => [r.i.id, r]));
  return mine.filter((i) => canViewProject(ctx, byId.get(i.id)!.p, m)).map((i) => {
    const r = byId.get(i.id)!;
    const ev = evaluateItem(i, r.p.startDate, today);
    return { ...ev, projectId: r.p.id, projectTitle: r.p.title, customerName: r.c.name, sectionTitle: r.s };
  });
}

export async function getItem(ctx: Ctx, itemId: string) {
  need(ctx, 'project.read');
  const { item, project } = await loadItem(ctx, itemId);
  const t = tenantOf(ctx);
  const ev = evaluateItem(item, project.startDate, todayOf(ctx));
  const files = await ctx.db.select({ id: evidence.id, name: evidence.originalName, size: evidence.size, createdAt: evidence.createdAt }).from(evidence)
      .where(and(eq(evidence.itemId, itemId), eq(evidence.tenantId, t)));
  const events = await ctx.db.select({ id: itemEvents.id, userId: itemEvents.userId, action: itemEvents.action, detail: itemEvents.detail, createdAt: itemEvents.createdAt, by: users.fullName }).from(itemEvents)
      .leftJoin(users, eq(users.id, itemEvents.userId)).where(and(eq(itemEvents.itemId, itemId), eq(itemEvents.tenantId, t)));
  return { item: ev, projectId: project.id, files, events };
}

/** Staff/supervisor/manager updates the execution fields of one item. */
export async function updateExecution(ctx: Ctx, itemId: string, patch: unknown) {
  need(ctx, 'item.execute');
  const t = tenantOf(ctx);
  try {
    return await ctx.db.transaction(async (tx) => {
          const db = tx as unknown as Db;
          const c = { ...ctx, db };
          const { item, checklistId } = await loadItem(c, itemId);
          const next = applyExecutionUpdate(item, patch, { userId: ctx.userId, role: ctx.role }, todayOf(ctx));
          await save(db, t, checklistId, next);
          await log(db, t, itemId, ctx.userId, item.status !== next.status ? 'STATUS' : 'UPDATE', item.status !== next.status ? `${item.status}→${next.status}` : undefined);
          return next;
        });
  } catch (e) { return asDalError(e); }
}

export async function setApproval(ctx: Ctx, itemId: string, level: ApprovalLevel, on: boolean) {
  need(ctx, level === 'MANAGER' ? 'item.approve.manager' : 'item.approve.supervisor');
  const t = tenantOf(ctx);
  try {
    return await ctx.db.transaction(async (tx) => {
          const db = tx as unknown as Db;
          const c = { ...ctx, db };
          const { item, project, checklistId } = await loadItem(c, itemId);
          if (!canApprove(level, ctx, project, await memberships(c))) throw forbidden('شما اجازه‌ی این تأیید را ندارید');
          const actor = { userId: ctx.userId, role: ctx.role };
          const next = on ? approve(item, level, actor) : revokeApproval(item, level, actor);
          await save(db, t, checklistId, next);
          await log(db, t, itemId, ctx.userId, on ? 'APPROVE' : 'REVOKE', level);
          return next;
        });
  } catch (e) { return asDalError(e); }
}

// ---- evidence ----
export const MAX_EVIDENCE_BYTES = 10 * 1024 * 1024;
const uploadRoot = () => path.resolve(process.env.UPLOAD_DIR ?? 'data/uploads');
const SAFE_EXT = /^\.[a-z0-9]{1,8}$/;

export async function addEvidence(ctx: Ctx, itemId: string, file: { name: string; bytes: Buffer; mime?: string | null }) {
  need(ctx, 'evidence.upload');
  const t = tenantOf(ctx);
  if (file.bytes.length === 0) throw invalid('فایل خالی است');
  if (file.bytes.length > MAX_EVIDENCE_BYTES) throw invalid('حجم فایل بیش از ۱۰ مگابایت است');
  await loadItem(ctx, itemId);
  const ext = path.extname(file.name).toLowerCase();
  const storedName = crypto.randomUUID() + (SAFE_EXT.test(ext) ? ext : '');
  const dir = path.join(uploadRoot(), t);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, storedName), file.bytes);
  const original = path.basename(file.name.replace(/\\/g, '/')).slice(0, 200) || 'file';
  const row = (await ctx.db.insert(evidence).output().values({ tenantId: t, itemId, originalName: original, storedName, size: file.bytes.length, mime: file.mime ?? null, uploadedById: ctx.userId }))[0];
  await log(ctx.db, t, itemId, ctx.userId, 'EVIDENCE', original);
  return { id: row.id, name: row.originalName, size: row.size };
}

/** Returns the on-disk path only after tenant + visibility checks; the stored name never comes from the client. */
export async function getEvidenceFile(ctx: Ctx, evidenceId: string) {
  need(ctx, 'project.read');
  const t = tenantOf(ctx);
  const ev = one(await ctx.db.select().from(evidence).where(and(eq(evidence.id, evidenceId), eq(evidence.tenantId, t))), 'فایل پیدا نشد');
  await loadItem(ctx, ev.itemId);
  const root = path.join(uploadRoot(), t);
  const full = path.resolve(root, ev.storedName);
  if (!full.startsWith(root + path.sep)) throw forbidden();
  if (!fs.existsSync(full)) throw notFound('فایل روی دیسک پیدا نشد');
  return { path: full, name: ev.originalName, mime: ev.mime ?? 'application/octet-stream' };
}

// ---- dashboards ----
export async function evaluatedForProject(ctx: Ctx, projectId: string, project: { startDate: string | null }): Promise<EvaluatedItem[]> {
  const t = tenantOf(ctx);
  const rows = await ctx.db.select({ i: checklistItems }).from(checklistItems).innerJoin(checklists, eq(checklists.id, checklistItems.checklistId))
      .where(and(eq(checklists.projectId, projectId), eq(checklists.tenantId, t), eq(checklistItems.tenantId, t)));
  return evaluateAll(rows.map((r) => rowToItem(r.i)), project.startDate, todayOf(ctx));
}

/** داشبورد چند پروژه با تعداد ثابتی پرس‌وجو (نه چند پرس‌وجو برای هر پروژه). پروژه‌ها باید از قبل با دسترسی کاربر فیلتر شده باشند. */
export async function projectDashboardsBulk<P extends { id: string; startDate: string | null }>(ctx: Ctx, projs: P[]) {
  need(ctx, 'dashboard.view');
  const t = tenantOf(ctx);
  const weights = await getWeights(ctx);
  const by = new Map<string, EItem[]>();
  for (let i = 0; i < projs.length; i += 500) {
    const rows = await ctx.db.select({ pid: checklists.projectId, i: checklistItems }).from(checklistItems).innerJoin(checklists, eq(checklists.id, checklistItems.checklistId))
      .where(and(eq(checklists.tenantId, t), eq(checklistItems.tenantId, t), inArray(checklists.projectId, projs.slice(i, i + 500).map((p) => p.id))));
    for (const r of rows) { const a = by.get(r.pid) ?? []; a.push(rowToItem(r.i)); by.set(r.pid, a); }
  }
  const today = todayOf(ctx);
  return projs.map((p) => { const items = evaluateAll(by.get(p.id) ?? [], p.startDate, today); return { p, d: { dashboard: dashboard(items, weights), items } }; });
}

export async function projectDashboard(ctx: Ctx, projectId: string) {
  need(ctx, 'dashboard.view');
  const { project, customer, dossier, team } = await loadProject(ctx, projectId);
  const items = await evaluatedForProject(ctx, projectId, project);
  const t = tenantOf(ctx);
  const names = new Map((await ctx.db.select({ id: users.id, n: users.fullName }).from(users).where(eq(users.tenantId, t))).map((u) => [u.id, u.n]));
  const d = dashboard(items, await getWeights(ctx));
  return { project, customer, dossier, team, dashboard: d, workload: d.workload.map((w) => ({ ...w, name: w.assigneeId ? names.get(w.assigneeId) ?? '—' : 'بدون مسئول' })), items };
}

export async function teamDashboard(ctx: Ctx, teamId: string) {
  need(ctx, 'dashboard.view');
  const t = tenantOf(ctx);
  const m = await memberships(ctx);
  const rows = (await ctx.db.select().from(projects).where(and(eq(projects.tenantId, t), eq(projects.teamId, teamId)))).filter((p) => canViewProject(ctx, p, m));
  if (ctx.role !== 'FIRM_MANAGER' && !rows.length && !m.some((x) => x.teamId === teamId && x.userId === ctx.userId)) throw forbidden();
  return aggregate((await projectDashboardsBulk(ctx, rows)).map(({ p, d }) => ({ projectId: p.id, name: p.title, items: d.items })), await getWeights(ctx));
}

export async function customerDashboard(ctx: Ctx, customerId: string) {
  need(ctx, 'dashboard.view');
  const t = tenantOf(ctx);
  const m = await memberships(ctx);
  one(await ctx.db.select().from(customers).where(and(eq(customers.id, customerId), eq(customers.tenantId, t))), 'مشتری پیدا نشد');
  const ds = (await ctx.db.select({ id: dossiers.id }).from(dossiers).where(and(eq(dossiers.customerId, customerId), eq(dossiers.tenantId, t)))).map((d) => d.id);
  const rows = ds.length ? (await ctx.db.select().from(projects).where(and(eq(projects.tenantId, t), inArray(projects.dossierId, ds)))).filter((p) => canViewProject(ctx, p, m)) : [];
  return aggregate((await projectDashboardsBulk(ctx, rows)).map(({ p, d }) => ({ projectId: p.id, name: p.title, items: d.items })), await getWeights(ctx));
}

/** Excel export of a project's checklist (values only). */
export async function exportProject(ctx: Ctx, projectId: string) {
  need(ctx, 'checklist.export');
  const { project, customer } = await loadProject(ctx, projectId);
  const t = tenantOf(ctx);
  const cl = (await ctx.db.select().from(checklists).where(and(eq(checklists.projectId, projectId), eq(checklists.tenantId, t))))[0];
  if (!cl) throw notFound('برای این پروژه چک‌لیست ساخته نشده است');
  const sections = (await ctx.db.select().from(checklistSections).where(and(eq(checklistSections.checklistId, cl.id), eq(checklistSections.tenantId, t)))).map(rowToSection);
  const items = await evaluatedForProject(ctx, projectId, project);
  const names = await ctx.db.select({ id: users.id, n: users.fullName }).from(users).where(eq(users.tenantId, t));
  const info = await loadProject(ctx, projectId);
  const firm = (await ctx.db.select({ n: schema.tenants.name }).from(schema.tenants).where(eq(schema.tenants.id, t)))[0];
  const today = todayOf(ctx);
  return await buildChecklistWorkbook(
      { firm: firm?.n ?? '', customer: customer.name, dossier: info.dossier.title, project: project.title, year: project.year, startDate: project.startDate ?? '', team: info.team?.name ?? null, today, assignees: Object.fromEntries(names.map((u) => [u.id, u.n])) },
      sections, items, dashboard(items, await getWeights(ctx)),
    );
}
