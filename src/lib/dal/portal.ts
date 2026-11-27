import bcrypt from 'bcryptjs';
import { and, eq, inArray } from 'drizzle-orm';
import { schema } from '@/db';
import type { Db } from '@/db';
import { canBuildChecklist } from '../permissions';
import { evaluateAll, dashboard } from '../engine/evaluate';
import type { FinalStatus } from '../rules/constants';
import { type Ctx, pmap, DalError, forbidden, invalid, memberships, need, notFound, one, str, tenantOf, todayOf } from './core';
import { checkEmail } from './admin';
import { rowToItem } from './items';
import { weightsOfTenant } from './weights';

const { users, customers, dossiers, projects, checklists, checklistItems, checklistSections, tickets, docRequests } = schema;

/** The customer-facing status. Internal states (mismatch, critical, overdue, follow-up) are deliberately not revealed. */
export type ClientStatus = 'NOT_STARTED' | 'IN_PROGRESS' | 'NEEDS_DOCS' | 'DONE';
export const CLIENT_STATUS_LABELS: Record<ClientStatus, string> = { NOT_STARTED: 'شروع نشده', IN_PROGRESS: 'در حال انجام', NEEDS_DOCS: 'نیازمند مدرک از شما', DONE: 'انجام شد' };
export function clientStatusOf(f: FinalStatus | null): ClientStatus | null {
  switch (f) {
    case null: case 'OUT_OF_CONTRACT': return null;
    case 'DONE': return 'DONE';
    case 'NOT_DONE': return 'NOT_STARTED';
    case 'NEEDS_DOCS': return 'NEEDS_DOCS';
    default: return 'IN_PROGRESS';
  }
}

/** Validates a CLIENT context and returns its tenant + customer (re-checked against the database). */
export async function clientScope(ctx: Ctx): Promise<{ t: string; customerId: string }> {
  need(ctx, 'portal.use');
  if (ctx.role !== 'CLIENT' || !ctx.tenantId || !ctx.customerId) throw forbidden();
  const c = (await ctx.db.select({ id: customers.id }).from(customers).where(and(eq(customers.id, ctx.customerId), eq(customers.tenantId, ctx.tenantId))))[0];
  if (!c) throw forbidden();
  return { t: ctx.tenantId, customerId: c.id };
}

async function clientProjectRows(db: Db, t: string, customerId: string) {
  const ds = await db.select({ id: dossiers.id, type: dossiers.type, title: dossiers.title }).from(dossiers).where(and(eq(dossiers.customerId, customerId), eq(dossiers.tenantId, t)));
  if (!ds.length) return [];
  const ps = await db.select().from(projects).where(and(eq(projects.tenantId, t), inArray(projects.dossierId, ds.map((d) => d.id))));
  return ps.map((p) => ({ p, d: ds.find((x) => x.id === p.dossierId)! })).sort((a, b) => b.p.year - a.p.year);
}

async function loadEvaluated(db: Db, t: string, projectId: string, start: string | null, today: string) {
  const rows = await db.select({ i: checklistItems, sec: checklistSections.title, v: checklistItems.clientVisible }).from(checklistItems)
      .innerJoin(checklists, eq(checklists.id, checklistItems.checklistId)).innerJoin(checklistSections, eq(checklistSections.id, checklistItems.sectionId))
      .where(and(eq(checklists.projectId, projectId), eq(checklists.tenantId, t), eq(checklistItems.tenantId, t)));
  const ev = evaluateAll(rows.map((r) => rowToItem(r.i)), start, today);
  return ev.map((e, k) => ({ e, section: rows[k].sec, visible: rows[k].v }));
}

export async function portalHome(ctx: Ctx) {
  const { t, customerId } = await clientScope(ctx);
  const customer = one(await ctx.db.select().from(customers).where(and(eq(customers.id, customerId), eq(customers.tenantId, t))));
  const today = todayOf(ctx);
  const w = await weightsOfTenant(ctx.db, t);
  const projs = await pmap(await clientProjectRows(ctx.db, t, customerId), async ({ p, d }) => {
    const dash = dashboard((await loadEvaluated(ctx.db, t, p.id, p.startDate, today)).map((x) => x.e), w);
    return { id: p.id, title: p.title, year: p.year, dossierTitle: d.title, dossierType: d.type, progress: dash.physical, hasChecklist: dash.total > 0 };
  });
  const openTickets = (await ctx.db.select({ id: tickets.id, s: tickets.status }).from(tickets).where(and(eq(tickets.tenantId, t), eq(tickets.customerId, customerId)))).filter((x) => x.s !== 'CLOSED').length;
  const openRequests = (await ctx.db.select({ id: docRequests.id, s: docRequests.status }).from(docRequests).where(and(eq(docRequests.tenantId, t), eq(docRequests.customerId, customerId)))).filter((x) => x.s === 'OPEN').length;
  return { customer: { name: customer.name }, projects: projs, openTickets, openRequests };
}

export async function portalProject(ctx: Ctx, projectId: string) {
  const { t, customerId } = await clientScope(ctx);
  const row = (await clientProjectRows(ctx.db, t, customerId)).find((r) => r.p.id === projectId);
  if (!row) throw notFound('پروژه پیدا نشد');
  const all = await loadEvaluated(ctx.db, t, projectId, row.p.startDate, todayOf(ctx));
  const dash = dashboard(all.map((x) => x.e), await weightsOfTenant(ctx.db, t));
  const items = all.filter((x) => x.e.published && x.visible).flatMap((x) => {
    const status = clientStatusOf(x.e.finalStatus);
    return status ? [{ id: x.e.id, title: x.e.title, section: x.section, status, statusLabel: CLIENT_STATUS_LABELS[status], plannedDate: x.e.plannedDate }] : [];
  });
  return { project: { id: row.p.id, title: row.p.title, year: row.p.year, startDate: row.p.startDate, dossierTitle: row.d.title }, progress: dash.physical, hasChecklist: dash.total > 0, items };
}

// ---------- staff side: client users and item visibility ----------
const USERNAME_RE = /^[a-zA-Z0-9._-]{3,40}$/;

export async function listClientUsers(ctx: Ctx, customerId: string) {
  need(ctx, 'user.manage');
  const t = tenantOf(ctx);
  one(await ctx.db.select().from(customers).where(and(eq(customers.id, customerId), eq(customers.tenantId, t))), 'مشتری پیدا نشد');
  return await ctx.db.select({ id: users.id, username: users.username, fullName: users.fullName, email: users.email, active: users.active }).from(users)
      .where(and(eq(users.tenantId, t), eq(users.customerId, customerId), eq(users.role, 'CLIENT')));
}

export async function createClientUser(ctx: Ctx, customerId: string, input: { username: string; password: string; fullName: string; email?: string | null }) {
  need(ctx, 'user.manage');
  const t = tenantOf(ctx);
  one(await ctx.db.select().from(customers).where(and(eq(customers.id, customerId), eq(customers.tenantId, t))), 'مشتری پیدا نشد');
  if (!USERNAME_RE.test(input.username)) throw invalid('نام کاربری باید ۳ تا ۴۰ نویسه‌ی انگلیسی/عدد و . _ - باشد');
  if (typeof input.password !== 'string' || input.password.length < 8) throw invalid('رمز عبور باید حداقل ۸ نویسه باشد');
  const fullName = str(input.fullName, 'نام', 200)!;
  if ((await ctx.db.select().from(users).where(eq(users.username, input.username))).length) throw new DalError('CONFLICT', 'این نام کاربری قبلاً استفاده شده است');
  return { id: (await ctx.db.insert(users).output().values({ tenantId: t, username: input.username, passwordHash: bcrypt.hashSync(input.password, 10), fullName, role: 'CLIENT', customerId, email: checkEmail(input.email) }))[0].id };
}

export async function setClientActive(ctx: Ctx, userId: string, active: boolean) {
  need(ctx, 'user.manage');
  const r = await ctx.db.update(users).set({ active }).where(and(eq(users.id, userId), eq(users.tenantId, tenantOf(ctx)), eq(users.role, 'CLIENT'))).output();
  if (!r.length) throw notFound('کاربر پیدا نشد');
}

/** Firm manager sets a new password for a customer user (customers cannot change it themselves). */
export async function resetClientPassword(ctx: Ctx, userId: string, password: string) {
  need(ctx, 'user.manage');
  if (typeof password !== 'string' || password.length < 8) throw invalid('رمز عبور باید حداقل ۸ نویسه باشد');
  const r = await ctx.db.update(users).set({ passwordHash: bcrypt.hashSync(password, 10) }).where(and(eq(users.id, userId), eq(users.tenantId, tenantOf(ctx)), eq(users.role, 'CLIENT'))).output();
  if (!r.length) throw notFound('کاربر پیدا نشد');
}

async function guardBuild(ctx: Ctx, projectId: string) {
  need(ctx, 'checklist.build');
  const t = tenantOf(ctx);
  const project = one(await ctx.db.select().from(projects).where(and(eq(projects.id, projectId), eq(projects.tenantId, t))), 'پروژه پیدا نشد');
  if (!canBuildChecklist(ctx, project, await memberships(ctx))) throw forbidden('فقط سرپرست تیم این پروژه یا مدیر موسسه اجازه دارد');
  return t;
}

export async function clientVisibleIds(ctx: Ctx, projectId: string): Promise<string[]> {
  const t = await guardBuild(ctx, projectId);
  return (await ctx.db.select({ id: checklistItems.id, v: checklistItems.clientVisible }).from(checklistItems).innerJoin(checklists, eq(checklists.id, checklistItems.checklistId))
      .where(and(eq(checklists.projectId, projectId), eq(checklists.tenantId, t), eq(checklistItems.tenantId, t)))).filter((r) => r.v).map((r) => r.id);
}

/** Show/hide items for the customer. Only items of this project's checklist can be changed. */
export async function setClientVisible(ctx: Ctx, projectId: string, itemIds: string[], value: boolean) {
  const t = await guardBuild(ctx, projectId);
  const mine = (await ctx.db.select({ id: checklistItems.id }).from(checklistItems).innerJoin(checklists, eq(checklists.id, checklistItems.checklistId))
      .where(and(eq(checklists.projectId, projectId), eq(checklists.tenantId, t), eq(checklistItems.tenantId, t)))).map((x) => x.id);
  const ids = itemIds.filter((i) => mine.includes(i));
  if (!ids.length) throw invalid('آیتمی انتخاب نشده است');
  await ctx.db.update(checklistItems).set({ clientVisible: value }).where(and(eq(checklistItems.tenantId, t), inArray(checklistItems.id, ids)));
  return { changed: ids.length };
}
