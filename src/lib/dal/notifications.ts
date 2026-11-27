import { and, desc, eq, inArray } from 'drizzle-orm';
import { schema } from '@/db';
import type { Db } from '@/db';
import { flushOutbox, loadSmtp } from '../mail';
import { type Ctx, forbidden, need, notFound } from './core';

const { notifications, users, teamMembers, projects, dossiers } = schema;

export interface NotifyInput { kind: string; subject: string; body: string; link?: string | null }

/** Creates in-app notifications; with `email`, also queues an e-mail for recipients that have an address (when the firm has mail set up). */
export async function notify(db: Db, tenantId: string, userIds: string[], n: NotifyInput, email: boolean) {
  const ids = [...new Set(userIds)];
  if (!ids.length) return 0;
  const recips = await db.select({ id: users.id, email: users.email }).from(users).where(and(eq(users.tenantId, tenantId), eq(users.active, true), inArray(users.id, ids)));
  const smtp = email ? (await loadSmtp(db, tenantId)) : null;
  for (const r of recips) {
    const status = !email ? 'NONE' : r.email && smtp ? 'PENDING' : 'SKIPPED';
    await db.insert(notifications).values({ tenantId, userId: r.id, kind: n.kind, subject: n.subject, body: n.body, link: n.link ?? null, emailTo: email ? r.email : null, emailStatus: status });
  }
  return recips.length;
}

/** Fire-and-forget delivery after the data is saved (a mail problem never breaks the user's action). */
export async function queueFlush(db: Db, tenantId: string) {
  if (process.env.MAIL_AUTOFLUSH === '0') return;
  void flushOutbox(db, tenantId).catch(() => undefined);
}

/**
 * Who is responsible for a customer event: the supervisor(s) of the project's team.
 * Without a project, the supervisors of the teams of the customer's latest-year projects.
 * Falls back to the firm managers when there is no team/supervisor at all.
 */
export async function responsibleUsers(db: Db, tenantId: string, projectId: string | null, customerId?: string | null): Promise<string[]> {
  let teamIds: string[] = [];
  if (projectId) {
    const p = (await db.select().from(projects).where(and(eq(projects.id, projectId), eq(projects.tenantId, tenantId))))[0];
    if (p?.teamId) teamIds = [p.teamId];
  } else if (customerId) {
    const ps = (await db.select({ year: projects.year, teamId: projects.teamId }).from(projects).innerJoin(dossiers, eq(dossiers.id, projects.dossierId))
          .where(and(eq(projects.tenantId, tenantId), eq(dossiers.customerId, customerId)))).filter((x) => x.teamId);
    const latest = Math.max(0, ...ps.map((x) => x.year));
    teamIds = [...new Set(ps.filter((x) => x.year === latest).map((x) => x.teamId as string))];
  }
  if (teamIds.length) {
    const sup = await db.select({ id: users.id }).from(teamMembers).innerJoin(users, eq(users.id, teamMembers.userId))
          .where(and(inArray(teamMembers.teamId, teamIds), eq(teamMembers.tenantId, tenantId), eq(teamMembers.isSupervisor, true), eq(users.active, true)));
    if (sup.length) return [...new Set(sup.map((x) => x.id))];
  }
  return (await db.select({ id: users.id }).from(users).where(and(eq(users.tenantId, tenantId), eq(users.role, 'FIRM_MANAGER'), eq(users.active, true)))).map((x) => x.id);
}

function own(ctx: Ctx) {
  need(ctx, 'notification.view');
  if (!ctx.tenantId) throw forbidden();
  return ctx.tenantId;
}

export async function myNotifications(ctx: Ctx, limit = 100) {
  const t = own(ctx);
  return (await ctx.db.select().from(notifications).where(and(eq(notifications.tenantId, t), eq(notifications.userId, ctx.userId))).orderBy(desc(notifications.createdAt)))
    .slice(0, limit).map((n) => ({ id: n.id, kind: n.kind, subject: n.subject, body: n.body, link: n.link, read: !!n.readAt, createdAt: n.createdAt, emailStatus: n.emailStatus }));
}

export async function unreadCount(ctx: Ctx): Promise<number> {
  if (!ctx.tenantId) return 0;
  return (await ctx.db.select({ id: notifications.id, r: notifications.readAt }).from(notifications).where(and(eq(notifications.tenantId, ctx.tenantId), eq(notifications.userId, ctx.userId)))).filter((n) => !n.r).length;
}

export async function markRead(ctx: Ctx, id: string | null) {
  const t = own(ctx);
  const rows = await ctx.db.select({ id: notifications.id, r: notifications.readAt }).from(notifications).where(and(eq(notifications.tenantId, t), eq(notifications.userId, ctx.userId), ...(id ? [eq(notifications.id, id)] : [])));
  if (id && !rows.length) throw notFound('اعلان پیدا نشد');
  for (const r of rows.filter((x) => !x.r)) await ctx.db.update(notifications).set({ readAt: new Date() }).where(and(eq(notifications.id, r.id), eq(notifications.tenantId, t)));
}
