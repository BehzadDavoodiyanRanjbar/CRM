import { and, desc, eq } from 'drizzle-orm';
import { schema } from '@/db';
import type { Db } from '@/db';
import { canViewProject } from '../permissions';
import { normalizeJalali } from '../jalali';
import { filePath, storeFile } from '../files';
import { type Ctx, pmap, forbidden, invalid, memberships, need, one, str, tenantOf } from './core';
import { notify, queueFlush, responsibleUsers } from './notifications';
import { clientScope } from './portal';

const { tickets, ticketMessages, docRequests, clientFiles, customers, projects, dossiers, users } = schema;
type Ticket = typeof tickets.$inferSelect;

export const TICKET_STATUSES = ['OPEN', 'IN_PROGRESS', 'CLOSED'] as const;
export const TICKET_STATUS_LABELS: Record<string, string> = { OPEN: 'باز', IN_PROGRESS: 'در حال بررسی', CLOSED: 'بسته‌شده' };
export const REQUEST_STATUS_LABELS: Record<string, string> = { OPEN: 'در انتظار مشتری', RECEIVED: 'دریافت شد', CLOSED: 'بسته‌شده' };

const BODY_MAX = 5000;
const clientUserIds = async (db: Db, t: string, customerId: string) =>
  (await db.select({ id: users.id }).from(users).where(and(eq(users.tenantId, t), eq(users.customerId, customerId), eq(users.role, 'CLIENT'), eq(users.active, true)))).map((u) => u.id);

// ---------- staff-side visibility ----------
/** Manager: every customer of the firm. Supervisor: customers that have a project of one of his/her teams. */
async function staffCanSeeCustomer(ctx: Ctx, t: string, customerId: string): Promise<boolean> {
  if (ctx.role === 'FIRM_MANAGER') return true;
  const m = await memberships(ctx);
  const ds = (await ctx.db.select({ id: dossiers.id }).from(dossiers).where(and(eq(dossiers.customerId, customerId), eq(dossiers.tenantId, t)))).map((d) => d.id);
  const ps = (await ctx.db.select().from(projects).where(eq(projects.tenantId, t))).filter((p) => ds.includes(p.dossierId));
  return ps.some((p) => canViewProject(ctx, p, m));
}
async function staffCanSeeTicket(ctx: Ctx, t: string, tk: Ticket): Promise<boolean> {
  if (ctx.role === 'FIRM_MANAGER') return true;
  if (tk.projectId) {
    const p = (await ctx.db.select().from(projects).where(and(eq(projects.id, tk.projectId), eq(projects.tenantId, t))))[0];
    return !!p && canViewProject(ctx, p, await memberships(ctx));
  }
  return await staffCanSeeCustomer(ctx, t, tk.customerId);
}
/** دسترسی کارکنان غیرمدیر را یک‌بار برای کل موسسه حساب می‌کند (به‌جای پرس‌وجو برای هر ردیف). */
async function visibility(ctx: Ctx, t: string): Promise<{ customer: (id: string) => boolean; project: (id: string) => boolean }> {
  if (ctx.role === 'FIRM_MANAGER') return { customer: () => true, project: () => true };
  const m = await memberships(ctx);
  const ps = await ctx.db.select().from(projects).where(eq(projects.tenantId, t));
  const ds = await ctx.db.select({ id: dossiers.id, c: dossiers.customerId }).from(dossiers).where(eq(dossiers.tenantId, t));
  const dc = new Map(ds.map((d) => [d.id, d.c]));
  const visP = new Set(ps.filter((p) => canViewProject(ctx, p, m)).map((p) => p.id));
  const visC = new Set(ps.filter((p) => visP.has(p.id)).map((p) => dc.get(p.dossierId)).filter((x): x is string => !!x));
  return { customer: (id) => visC.has(id), project: (id) => visP.has(id) };
}

async function staffTicket(ctx: Ctx, id: string): Promise<{ t: string; tk: Ticket }> {
  need(ctx, 'ticket.manage');
  const t = tenantOf(ctx);
  const tk = one(await ctx.db.select().from(tickets).where(and(eq(tickets.id, id), eq(tickets.tenantId, t))), 'تیکت پیدا نشد');
  if (!(await staffCanSeeTicket(ctx, t, tk))) throw forbidden();
  return { t, tk };
}

async function messagesOf(db: Db, t: string, ticketId: string, includeInternal: boolean) {
  return (await db.select({ id: ticketMessages.id, kind: ticketMessages.authorKind, body: ticketMessages.body, internal: ticketMessages.internal, createdAt: ticketMessages.createdAt, by: users.fullName })
      .from(ticketMessages).leftJoin(users, eq(users.id, ticketMessages.authorId)).where(and(eq(ticketMessages.ticketId, ticketId), eq(ticketMessages.tenantId, t))))
    .filter((m) => includeInternal || !m.internal).sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
}
const filesOf = async (db: Db, t: string, where: { ticketId?: string; requestId?: string }) =>
  await db.select({ id: clientFiles.id, name: clientFiles.originalName, size: clientFiles.size, createdAt: clientFiles.createdAt, ticketId: clientFiles.ticketId, requestId: clientFiles.requestId })
        .from(clientFiles).where(and(eq(clientFiles.tenantId, t), ...(where.ticketId ? [eq(clientFiles.ticketId, where.ticketId)] : []), ...(where.requestId ? [eq(clientFiles.requestId, where.requestId)] : [])));

// ================= CLIENT =================
async function clientProject(db: Db, t: string, customerId: string, projectId: string | null | undefined) {
  if (!projectId) return null;
  const p = (await db.select({ id: projects.id, cid: dossiers.customerId }).from(projects).innerJoin(dossiers, eq(dossiers.id, projects.dossierId))
      .where(and(eq(projects.id, projectId), eq(projects.tenantId, t))))[0];
  if (!p || p.cid !== customerId) throw invalid('پروژه‌ی انتخاب‌شده معتبر نیست');
  return p.id;
}

export async function clientCreateTicket(ctx: Ctx, input: { subject: string; body: string; projectId?: string | null }) {
  const { t, customerId } = await clientScope(ctx);
  const subject = str(input.subject, 'موضوع', 200)!, body = str(input.body, 'متن پیام', BODY_MAX)!;
  const projectId = await clientProject(ctx.db, t, customerId, input.projectId);
  const id = await ctx.db.transaction(async (tx) => {
      const db = tx as unknown as Db;
      const tk = (await db.insert(tickets).output().values({ tenantId: t, customerId, projectId, subject, createdById: ctx.userId }))[0];
      await db.insert(ticketMessages).values({ tenantId: t, ticketId: tk.id, authorId: ctx.userId, authorKind: 'CLIENT', body });
      const cname = (await db.select({ n: customers.name }).from(customers).where(eq(customers.id, customerId)))[0]?.n ?? '';
      await notify(db, t, await responsibleUsers(db, t, projectId, customerId), { kind: 'TICKET_NEW', subject: `تیکت جدید از ${cname}: ${subject}`, body: `${cname} یک تیکت جدید ثبت کرد.\n\nموضوع: ${subject}\n\n${body}`, link: `/tickets/${tk.id}` }, true);
      return tk.id;
    });
  await queueFlush(ctx.db, t);
  return { id };
}

export async function clientListTickets(ctx: Ctx) {
  const { t, customerId } = await clientScope(ctx);
  return (await ctx.db.select().from(tickets).where(and(eq(tickets.tenantId, t), eq(tickets.customerId, customerId))).orderBy(desc(tickets.updatedAt)))
    .map((x) => ({ id: x.id, subject: x.subject, status: x.status, updatedAt: x.updatedAt, projectId: x.projectId }));
}

async function clientTicket(ctx: Ctx, id: string) {
  const { t, customerId } = await clientScope(ctx);
  const tk = one(await ctx.db.select().from(tickets).where(and(eq(tickets.id, id), eq(tickets.tenantId, t), eq(tickets.customerId, customerId))), 'تیکت پیدا نشد');
  return { t, customerId, tk };
}

export async function clientGetTicket(ctx: Ctx, id: string) {
  const { t, tk } = await clientTicket(ctx, id);
  return { ticket: { id: tk.id, subject: tk.subject, status: tk.status, projectId: tk.projectId }, messages: (await messagesOf(ctx.db, t, id, false)).map(({ internal: _i, ...m }) => m), files: await filesOf(ctx.db, t, { ticketId: id }) };
}

export async function clientReply(ctx: Ctx, ticketId: string, bodyRaw: string) {
  const { t, tk } = await clientTicket(ctx, ticketId);
  const body = str(bodyRaw, 'متن پیام', BODY_MAX)!;
  await ctx.db.transaction(async (tx) => {
        const db = tx as unknown as Db;
        await db.insert(ticketMessages).values({ tenantId: t, ticketId, authorId: ctx.userId, authorKind: 'CLIENT', body });
        await db.update(tickets).set({ status: 'OPEN', updatedAt: new Date() }).where(and(eq(tickets.id, ticketId), eq(tickets.tenantId, t)));
        await notify(db, t, await responsibleUsers(db, t, tk.projectId, tk.customerId), { kind: 'TICKET_REPLY', subject: `پاسخ مشتری در تیکت: ${tk.subject}`, body: `مشتری پیام جدیدی ثبت کرد.\n\n${body}`, link: `/tickets/${ticketId}` }, true);
      });
  await queueFlush(ctx.db, t);
}

export async function clientAddTicketFile(ctx: Ctx, ticketId: string, file: { name: string; bytes: Buffer; mime?: string | null }) {
  const { t, customerId } = await clientTicket(ctx, ticketId);
  const f = storeFile(t, 'client', file.name, file.bytes);
  await ctx.db.insert(clientFiles).values({ tenantId: t, customerId, ticketId, originalName: f.originalName, storedName: f.storedName, size: f.size, mime: file.mime ?? null, uploadedById: ctx.userId });
  await ctx.db.update(tickets).set({ updatedAt: new Date() }).where(and(eq(tickets.id, ticketId), eq(tickets.tenantId, t)));
  return { name: f.originalName };
}

export async function clientListRequests(ctx: Ctx) {
  const { t, customerId } = await clientScope(ctx);
  return pmap(await ctx.db.select().from(docRequests).where(and(eq(docRequests.tenantId, t), eq(docRequests.customerId, customerId))).orderBy(desc(docRequests.createdAt)), async (r) => ({ id: r.id, title: r.title, description: r.description, dueDate: r.dueDate, status: r.status, projectId: r.projectId, files: await filesOf(ctx.db, t, { requestId: r.id }) }));
}

export async function clientUploadForRequest(ctx: Ctx, requestId: string, file: { name: string; bytes: Buffer; mime?: string | null }) {
  const { t, customerId } = await clientScope(ctx);
  const rq = one(await ctx.db.select().from(docRequests).where(and(eq(docRequests.id, requestId), eq(docRequests.tenantId, t), eq(docRequests.customerId, customerId))), 'درخواست پیدا نشد');
  if (rq.status === 'CLOSED') throw invalid('این درخواست بسته شده است');
  const f = storeFile(t, 'client', file.name, file.bytes);
  await ctx.db.transaction(async (tx) => {
        const db = tx as unknown as Db;
        await db.insert(clientFiles).values({ tenantId: t, customerId, requestId, originalName: f.originalName, storedName: f.storedName, size: f.size, mime: file.mime ?? null, uploadedById: ctx.userId });
        await db.update(docRequests).set({ status: 'RECEIVED' }).where(and(eq(docRequests.id, requestId), eq(docRequests.tenantId, t)));
        const cname = (await db.select({ n: customers.name }).from(customers).where(eq(customers.id, customerId)))[0]?.n ?? '';
        await notify(db, t, await responsibleUsers(db, t, rq.projectId, customerId), { kind: 'REQUEST_FILE', subject: `مدرک جدید از ${cname}: ${rq.title}`, body: `${cname} فایل «${f.originalName}» را برای درخواست «${rq.title}» ارسال کرد.`, link: `/customers/${customerId}` }, true);
      });
  await queueFlush(ctx.db, t);
  return { name: f.originalName };
}

// ================= STAFF =================
export async function listTickets(ctx: Ctx) {
  need(ctx, 'ticket.manage');
  const t = tenantOf(ctx);
  const all = await ctx.db.select({ tk: tickets, cname: customers.name }).from(tickets).innerJoin(customers, eq(customers.id, tickets.customerId)).where(eq(tickets.tenantId, t)).orderBy(desc(tickets.updatedAt));
  const v = await visibility(ctx, t);
  return all.filter((r) => (r.tk.projectId ? v.project(r.tk.projectId) : v.customer(r.tk.customerId))).map((r) => ({ id: r.tk.id, subject: r.tk.subject, status: r.tk.status, customerId: r.tk.customerId, customerName: r.cname, updatedAt: r.tk.updatedAt }));
}

export async function getTicket(ctx: Ctx, id: string) {
  const { t, tk } = await staffTicket(ctx, id);
  const c = (await ctx.db.select({ n: customers.name }).from(customers).where(eq(customers.id, tk.customerId)))[0];
  return { ticket: tk, customerName: c?.n ?? '', messages: await messagesOf(ctx.db, t, id, true), files: await filesOf(ctx.db, t, { ticketId: id }) };
}

export async function staffReply(ctx: Ctx, ticketId: string, bodyRaw: string, internal = false) {
  const { t, tk } = await staffTicket(ctx, ticketId);
  const body = str(bodyRaw, 'متن پیام', BODY_MAX)!;
  await ctx.db.transaction(async (tx) => {
        const db = tx as unknown as Db;
        await db.insert(ticketMessages).values({ tenantId: t, ticketId, authorId: ctx.userId, authorKind: 'STAFF', body, internal });
        await db.update(tickets).set({ status: tk.status === 'OPEN' && !internal ? 'IN_PROGRESS' : tk.status, updatedAt: new Date() }).where(and(eq(tickets.id, ticketId), eq(tickets.tenantId, t)));
        if (!internal) await notify(db, t, await clientUserIds(db, t, tk.customerId), { kind: 'TICKET_REPLY', subject: `پاسخ موسسه به تیکت: ${tk.subject}`, body: 'موسسه به تیکت شما پاسخ داد.', link: `/portal/tickets/${ticketId}` }, true);
      });
  await queueFlush(ctx.db, t);
}

export async function setTicketStatus(ctx: Ctx, ticketId: string, status: string) {
  const { t, tk } = await staffTicket(ctx, ticketId);
  if (!(TICKET_STATUSES as readonly string[]).includes(status)) throw invalid('وضعیت نامعتبر است');
  await ctx.db.update(tickets).set({ status, updatedAt: new Date() }).where(and(eq(tickets.id, ticketId), eq(tickets.tenantId, t)));
  if (status === 'CLOSED') await notify(ctx.db, t, await clientUserIds(ctx.db, t, tk.customerId), { kind: 'TICKET_CLOSED', subject: `تیکت بسته شد: ${tk.subject}`, body: 'تیکت شما بسته شد.', link: `/portal/tickets/${ticketId}` }, true);
  if (status === 'CLOSED') await queueFlush(ctx.db, t);
}

export async function staffAddTicketFile(ctx: Ctx, ticketId: string, file: { name: string; bytes: Buffer; mime?: string | null }) {
  const { t, tk } = await staffTicket(ctx, ticketId);
  const f = storeFile(t, 'client', file.name, file.bytes);
  await ctx.db.insert(clientFiles).values({ tenantId: t, customerId: tk.customerId, ticketId, originalName: f.originalName, storedName: f.storedName, size: f.size, mime: file.mime ?? null, uploadedById: ctx.userId });
}

export async function createRequest(ctx: Ctx, customerId: string, input: { title: string; description?: string | null; dueDate?: string | null; projectId?: string | null }) {
  need(ctx, 'ticket.manage');
  const t = tenantOf(ctx);
  one(await ctx.db.select().from(customers).where(and(eq(customers.id, customerId), eq(customers.tenantId, t))), 'مشتری پیدا نشد');
  if (!(await staffCanSeeCustomer(ctx, t, customerId))) throw forbidden();
  const title = str(input.title, 'عنوان', 200)!;
  const due = input.dueDate && input.dueDate.trim() ? normalizeJalali(input.dueDate) : null;
  if (input.dueDate && input.dueDate.trim() && !due) throw invalid('تاریخ شمسی نامعتبر است (نمونه: 1403/02/05)');
  const projectId = await clientProject(ctx.db, t, customerId, input.projectId);
  const rq = (await ctx.db.insert(docRequests).output().values({ tenantId: t, customerId, projectId, title, description: str(input.description, 'توضیحات', BODY_MAX, false), dueDate: due, createdById: ctx.userId }))[0];
  await notify(ctx.db, t, await clientUserIds(ctx.db, t, customerId), { kind: 'REQUEST_NEW', subject: `درخواست مدرک: ${title}`, body: `موسسه از شما مدرکی خواسته است: ${title}`, link: '/portal' }, true);
  await queueFlush(ctx.db, t);
  return { id: rq.id };
}

export async function listRequests(ctx: Ctx, customerId: string) {
  need(ctx, 'ticket.manage');
  const t = tenantOf(ctx);
  one(await ctx.db.select().from(customers).where(and(eq(customers.id, customerId), eq(customers.tenantId, t))), 'مشتری پیدا نشد');
  if (!(await staffCanSeeCustomer(ctx, t, customerId))) throw forbidden();
  return pmap(await ctx.db.select().from(docRequests).where(and(eq(docRequests.tenantId, t), eq(docRequests.customerId, customerId))).orderBy(desc(docRequests.createdAt)), async (r) => ({ ...r, files: await filesOf(ctx.db, t, { requestId: r.id }) }));
}

/** همه‌ی درخواست‌های مدرک موسسه (بدون فایل‌ها) برای گزارش‌ها؛ فقط مشتریانی که کاربر می‌بیند. */
export async function listRequestsForReport(ctx: Ctx) {
  need(ctx, 'ticket.manage');
  const t = tenantOf(ctx); const v = await visibility(ctx, t);
  return (await ctx.db.select().from(docRequests).where(eq(docRequests.tenantId, t))).filter((r) => v.customer(r.customerId));
}

export async function setRequestStatus(ctx: Ctx, requestId: string, status: 'OPEN' | 'CLOSED') {
  need(ctx, 'ticket.manage');
  const t = tenantOf(ctx);
  const rq = one(await ctx.db.select().from(docRequests).where(and(eq(docRequests.id, requestId), eq(docRequests.tenantId, t))), 'درخواست پیدا نشد');
  if (!(await staffCanSeeCustomer(ctx, t, rq.customerId))) throw forbidden();
  if (status !== 'OPEN' && status !== 'CLOSED') throw invalid('وضعیت نامعتبر است');
  await ctx.db.update(docRequests).set({ status }).where(and(eq(docRequests.id, requestId), eq(docRequests.tenantId, t)));
}

/** Customer-side view for staff: tickets of one customer (for the customer page). */
export async function ticketsOfCustomer(ctx: Ctx, customerId: string) {
  return (await listTickets(ctx)).filter((x) => x.customerId === customerId);
}

// ================= FILES (both sides) =================
export async function getClientFile(ctx: Ctx, fileId: string) {
  if (ctx.role === 'CLIENT') {
    const { t, customerId } = await clientScope(ctx);
    const f = one(await ctx.db.select().from(clientFiles).where(and(eq(clientFiles.id, fileId), eq(clientFiles.tenantId, t), eq(clientFiles.customerId, customerId))), 'فایل پیدا نشد');
    return { path: filePath(t, 'client', f.storedName), name: f.originalName };
  }
  need(ctx, 'ticket.manage');
  const t = tenantOf(ctx);
  const f = one(await ctx.db.select().from(clientFiles).where(and(eq(clientFiles.id, fileId), eq(clientFiles.tenantId, t))), 'فایل پیدا نشد');
  if (!(await staffCanSeeCustomer(ctx, t, f.customerId))) throw forbidden();
  return { path: filePath(t, 'client', f.storedName), name: f.originalName };
}
