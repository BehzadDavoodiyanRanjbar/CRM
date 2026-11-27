import { and, eq, inArray } from 'drizzle-orm';
import { schema } from '@/db';
import { canViewProject, type Membership } from '../permissions';
import { normalizeJalali } from '../jalali';
import { searchKey } from '../text';
import { DOSSIER_TYPES, type DossierType } from '../labels';
import { DalError, type Ctx, forbidden, invalid, memberships, need, notFound, one, str, tenantOf } from './core';

const { customers, contacts, customerNotes, dossiers, projects, teams, checklists, checklistItems, tickets, docRequests, contracts, clientFiles, finStatements, finRemarks, invoices, receipts } = schema;

const chunk = <T,>(a: T[], n = 500) => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, i * n + n));

/**
 * SQL Server حذف زنجیره‌ای چندمسیره ندارد؛ پس پیش از حذف پروژه‌ها، ارجاع‌های «اختیاری» به آن‌ها صریحاً خالی می‌شود
 * و صورت‌های مالی (و ایرادهای آن‌ها) به ترتیب درست پاک می‌شوند. باید داخل تراکنش صدا زده شود.
 */
async function purgeProjects(db: Ctx['db'], t: string, ids: string[]) {
  for (const c of chunk(ids)) {
    await db.update(contracts).set({ projectId: null }).where(and(eq(contracts.tenantId, t), inArray(contracts.projectId, c)));
    await db.update(invoices).set({ projectId: null }).where(and(eq(invoices.tenantId, t), inArray(invoices.projectId, c)));
    await db.update(tickets).set({ projectId: null }).where(and(eq(tickets.tenantId, t), inArray(tickets.projectId, c)));
    await db.update(docRequests).set({ projectId: null }).where(and(eq(docRequests.tenantId, t), inArray(docRequests.projectId, c)));
    const sts = (await db.select({ id: finStatements.id }).from(finStatements).where(and(eq(finStatements.tenantId, t), inArray(finStatements.projectId, c)))).map((x) => x.id);
    for (const sc of chunk(sts)) await db.delete(finRemarks).where(and(eq(finRemarks.tenantId, t), inArray(finRemarks.statementId, sc)));
    await db.delete(finStatements).where(and(eq(finStatements.tenantId, t), inArray(finStatements.projectId, c)));
  }
}

// ---------- customers ----------
export async function listCustomers(ctx: Ctx, q?: string) {
  need(ctx, 'customer.read');
  const t = tenantOf(ctx);
  const rows = await ctx.db.select().from(customers).where(eq(customers.tenantId, t));
  const key = q ? searchKey(q) : '';
  const out = key ? rows.filter((c) => searchKey([c.name, c.nationalId, c.economicCode, c.phone].filter(Boolean).join(' ')).includes(key)) : rows;
  return out.sort((a, b) => a.name.localeCompare(b.name, 'fa'));
}

export type CustomerInput = { name: string; nationalId?: string | null; economicCode?: string | null; phone?: string | null; address?: string | null; personType?: number | string | null; postalCode?: string | null; branchCode?: string | null; passportNo?: string | null; city?: string | null; province?: string | null; regNo?: string | null };

const customerValues = (i: CustomerInput) => ({
  name: str(i.name, 'نام مشتری', 200)!, nationalId: str(i.nationalId, 'شناسه ملی', 30, false), economicCode: str(i.economicCode, 'کد اقتصادی', 30, false),
  phone: str(i.phone, 'تلفن', 40, false), address: str(i.address, 'نشانی', 500, false),
  // مشخصات خریدار صورتحساب الکترونیک؛ اگر در ورودی نیامده باشد مقدار قبلی دست‌نخورده می‌ماند
  ...(i.personType !== undefined ? { personType: personType(i.personType) } : {}),
  ...(i.postalCode !== undefined ? { postalCode: digitsOnly(i.postalCode, 'کد پستی', 10) } : {}),
  ...(i.branchCode !== undefined ? { branchCode: str(i.branchCode, 'کد شعبه', 20, false) } : {}),
  ...(i.passportNo !== undefined ? { passportNo: str(i.passportNo, 'شماره گذرنامه', 30, false) } : {}),
  ...(i.city !== undefined ? { city: str(i.city, 'شهر', 100, false) } : {}),
  ...(i.province !== undefined ? { province: str(i.province, 'استان', 100, false) } : {}),
  ...(i.regNo !== undefined ? { regNo: str(i.regNo, 'شماره ثبت', 40, false) } : {}),
});
function personType(v: unknown): number | null { if (v === null || v === '') return null; const n = Number(v); if (![1, 2, 3, 4].includes(n)) throw invalid('نوع شخص معتبر نیست'); return n; }
function digitsOnly(v: unknown, label: string, len: number): string | null { const t = String(v ?? '').replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d))).trim(); if (!t) return null; if (!new RegExp(`^\\d{${len}}$`).test(t)) throw invalid(`${label} باید ${len} رقم باشد`); return t; }

export async function createCustomer(ctx: Ctx, input: CustomerInput) {
  need(ctx, 'customer.write');
  return { id: (await ctx.db.insert(customers).output().values({ tenantId: tenantOf(ctx), ...customerValues(input) }))[0].id };
}

export async function updateCustomer(ctx: Ctx, id: string, input: CustomerInput) {
  need(ctx, 'customer.write');
  const r = await ctx.db.update(customers).set(customerValues(input)).where(and(eq(customers.id, id), eq(customers.tenantId, tenantOf(ctx)))).output();
  if (!r.length) throw notFound('مشتری پیدا نشد');
}

export async function deleteCustomer(ctx: Ctx, id: string) {
  need(ctx, 'customer.write');
  const t = tenantOf(ctx);
  await ctx.db.transaction(async (tx) => {
    const c = (await tx.select({ id: customers.id }).from(customers).where(and(eq(customers.id, id), eq(customers.tenantId, t))))[0];
    if (!c) throw notFound('مشتری پیدا نشد');
    const fin = (await tx.select({ id: invoices.id }).from(invoices).where(and(eq(invoices.tenantId, t), eq(invoices.customerId, id))))[0] ?? (await tx.select({ id: receipts.id }).from(receipts).where(and(eq(receipts.tenantId, t), eq(receipts.customerId, id))))[0];
    if (fin) throw new DalError('CONFLICT', 'این مشتری فاکتور یا دریافت مالی دارد و حذف نمی‌شود (سوابق مالی باید حفظ شود)؛ ابتدا آن‌ها را حذف کنید');
    const ds = await tx.select({ id: dossiers.id }).from(dossiers).where(and(eq(dossiers.customerId, id), eq(dossiers.tenantId, t)));
    const ps = ds.length ? await tx.select({ id: projects.id }).from(projects).where(and(eq(projects.tenantId, t), inArray(projects.dossierId, ds.map((d) => d.id)))) : [];
    await tx.delete(clientFiles).where(and(eq(clientFiles.tenantId, t), eq(clientFiles.customerId, id)));
    await tx.delete(tickets).where(and(eq(tickets.tenantId, t), eq(tickets.customerId, id)));
    await tx.delete(docRequests).where(and(eq(docRequests.tenantId, t), eq(docRequests.customerId, id)));
    await tx.delete(contracts).where(and(eq(contracts.tenantId, t), eq(contracts.customerId, id)));
    await purgeProjects(tx, t, ps.map((p) => p.id));
    await tx.delete(customers).where(and(eq(customers.id, id), eq(customers.tenantId, t)));
  });
}

export async function getCustomer(ctx: Ctx, id: string) {
  need(ctx, 'customer.read');
  const t = tenantOf(ctx);
  const customer = one(await ctx.db.select().from(customers).where(and(eq(customers.id, id), eq(customers.tenantId, t))), 'مشتری پیدا نشد');
  const cs = await ctx.db.select().from(contacts).where(and(eq(contacts.customerId, id), eq(contacts.tenantId, t)));
  const notes = (await ctx.db.select().from(customerNotes).where(and(eq(customerNotes.customerId, id), eq(customerNotes.tenantId, t))))
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  const ds = await ctx.db.select().from(dossiers).where(and(eq(dossiers.customerId, id), eq(dossiers.tenantId, t)));
  const ps = ds.length ? (await ctx.db.select().from(projects).where(and(inArray(projects.dossierId, ds.map((d) => d.id)), eq(projects.tenantId, t)))) : [];
  return { customer, contacts: cs, notes, dossiers: ds.map((d) => ({ ...d, projects: ps.filter((p) => p.dossierId === d.id).sort((a, b) => a.year - b.year) })) };
}

export async function addContact(ctx: Ctx, customerId: string, input: { name: string; position?: string | null; phone?: string | null; email?: string | null }) {
  need(ctx, 'customer.write');
  const t = tenantOf(ctx);
  one(await ctx.db.select().from(customers).where(and(eq(customers.id, customerId), eq(customers.tenantId, t))), 'مشتری پیدا نشد');
  return { id: (await ctx.db.insert(contacts).output().values({
      tenantId: t, customerId, name: str(input.name, 'نام', 200)!, position: str(input.position, 'سمت', 100, false),
      phone: str(input.phone, 'تلفن', 40, false), email: str(input.email, 'ایمیل', 200, false),
    }))[0].id };
}

export async function removeContact(ctx: Ctx, id: string) {
  need(ctx, 'customer.write');
  const r = await ctx.db.delete(contacts).where(and(eq(contacts.id, id), eq(contacts.tenantId, tenantOf(ctx)))).output();
  if (!r.length) throw notFound('مورد پیدا نشد');
}

/** Notes log: supervisors and managers can add; entries are append-only. */
export async function addNote(ctx: Ctx, customerId: string, text: string) {
  need(ctx, 'customer.note');
  const t = tenantOf(ctx);
  one(await ctx.db.select().from(customers).where(and(eq(customers.id, customerId), eq(customers.tenantId, t))), 'مشتری پیدا نشد');
  return { id: (await ctx.db.insert(customerNotes).output().values({ tenantId: t, customerId, authorId: ctx.userId, text: str(text, 'متن یادداشت', 4000)! }))[0].id };
}

// ---------- dossiers ----------
export async function createDossier(ctx: Ctx, customerId: string, input: { type: string; title: string }) {
  need(ctx, 'dossier.write');
  const t = tenantOf(ctx);
  one(await ctx.db.select().from(customers).where(and(eq(customers.id, customerId), eq(customers.tenantId, t))), 'مشتری پیدا نشد');
  if (!(DOSSIER_TYPES as readonly string[]).includes(input.type)) throw invalid('نوع پرونده نامعتبر است');
  return { id: (await ctx.db.insert(dossiers).output().values({ tenantId: t, customerId, type: input.type, title: str(input.title, 'عنوان پرونده', 200)! }))[0].id };
}

export async function deleteDossier(ctx: Ctx, id: string) {
  need(ctx, 'dossier.write');
  const t = tenantOf(ctx);
  await ctx.db.transaction(async (tx) => {
    const d = (await tx.select({ id: dossiers.id }).from(dossiers).where(and(eq(dossiers.id, id), eq(dossiers.tenantId, t))))[0];
    if (!d) throw notFound('پرونده پیدا نشد');
    const ps = await tx.select({ id: projects.id }).from(projects).where(and(eq(projects.tenantId, t), eq(projects.dossierId, id)));
    await purgeProjects(tx, t, ps.map((p) => p.id));
    await tx.delete(dossiers).where(and(eq(dossiers.id, id), eq(dossiers.tenantId, t)));
  });
}

// ---------- projects ----------
function checkYearAndStart(year: unknown, startDate: string) {
  const y = Number(year);
  if (!Number.isInteger(y) || y < 1300 || y > 1500) throw invalid('سال شمسی نامعتبر است (مثلاً ۱۴۰۳)');
  const s = normalizeJalali(startDate);
  if (!s) throw invalid('تاریخ شروع شمسی نامعتبر است (نمونه: 1403/01/01)');
  return { y, s };
}

async function checkTeam(ctx: Ctx, teamId: string | null | undefined) {
  if (!teamId) return null;
  const t = (await ctx.db.select().from(teams).where(and(eq(teams.id, teamId), eq(teams.tenantId, tenantOf(ctx)))))[0];
  if (!t) throw notFound('تیم پیدا نشد');
  if (!t.active) throw invalid('این تیم غیرفعال است');
  return t.id;
}

export async function createProject(ctx: Ctx, dossierId: string, input: { year: number; title?: string; startDate: string; teamId?: string | null }) {
  need(ctx, 'project.write');
  const t = tenantOf(ctx);
  const d = one(await ctx.db.select().from(dossiers).where(and(eq(dossiers.id, dossierId), eq(dossiers.tenantId, t))), 'پرونده پیدا نشد');
  const { y, s } = checkYearAndStart(input.year, input.startDate);
  if ((await ctx.db.select().from(projects).where(and(eq(projects.dossierId, d.id), eq(projects.year, y)))).length)
    throw new DalError('CONFLICT', 'برای این پرونده در این سال قبلاً پروژه ساخته شده است');
  const title = str(input.title, 'عنوان پروژه', 200, false) ?? `پروژه ${d.title} سال ${y}`;
  return { id: (await ctx.db.insert(projects).output().values({ tenantId: t, dossierId, year: y, title, startDate: s, teamId: await checkTeam(ctx, input.teamId) }))[0].id };
}

/**
 * Update title/start date/team. Reassigning the team clears the assignee of items whose assignee
 * is not a member of the new team (they would otherwise keep seeing a project they left).
 */
export async function updateProject(ctx: Ctx, id: string, patch: { title?: string; startDate?: string; teamId?: string | null }) {
  need(ctx, 'project.write');
  const t = tenantOf(ctx);
  const p = one(await ctx.db.select().from(projects).where(and(eq(projects.id, id), eq(projects.tenantId, t))), 'پروژه پیدا نشد');
  const set: Partial<typeof projects.$inferInsert> = {};
  if (patch.title !== undefined) set.title = str(patch.title, 'عنوان پروژه', 200)!;
  if (patch.startDate !== undefined) set.startDate = checkYearAndStart(p.year, patch.startDate).s;
  let cleared = 0;
  if (patch.teamId !== undefined) {
    set.teamId = (await checkTeam(ctx, patch.teamId));
    if (set.teamId !== p.teamId) {
      const memberIds = set.teamId
        ? (await ctx.db.select({ u: schema.teamMembers.userId }).from(schema.teamMembers).where(and(eq(schema.teamMembers.teamId, set.teamId), eq(schema.teamMembers.tenantId, t)))).map((x) => x.u)
        : [];
      const cl = (await ctx.db.select().from(checklists).where(and(eq(checklists.projectId, id), eq(checklists.tenantId, t))))[0];
      if (cl) {
        const items = await ctx.db.select().from(checklistItems).where(and(eq(checklistItems.checklistId, cl.id), eq(checklistItems.tenantId, t)));
        for (const it of items) if (it.assigneeId && !memberIds.includes(it.assigneeId)) {
          await ctx.db.update(checklistItems).set({ assigneeId: null }).where(and(eq(checklistItems.id, it.id), eq(checklistItems.tenantId, t)));
          cleared++;
        }
      }
    }
  }
  if (Object.keys(set).length) await ctx.db.update(projects).set(set).where(and(eq(projects.id, id), eq(projects.tenantId, t)));
  return { clearedAssignments: cleared };
}

export async function deleteProject(ctx: Ctx, id: string) {
  need(ctx, 'project.write');
  const t = tenantOf(ctx);
  await ctx.db.transaction(async (tx) => {
    const p = (await tx.select({ id: projects.id }).from(projects).where(and(eq(projects.id, id), eq(projects.tenantId, t))))[0];
    if (!p) throw notFound('پروژه پیدا نشد');
    await purgeProjects(tx, t, [id]);
    await tx.delete(projects).where(and(eq(projects.id, id), eq(projects.tenantId, t)));
  });
}

/** Loads a project the caller may view (manager: all; supervisor/staff: only projects of their teams). */
export async function loadProject(ctx: Ctx, id: string, m?: Membership[]) {
  need(ctx, 'project.read');
  const t = tenantOf(ctx);
  const row = (await ctx.db.select({ p: projects, d: dossiers, c: customers }).from(projects)
      .innerJoin(dossiers, eq(dossiers.id, projects.dossierId)).innerJoin(customers, eq(customers.id, dossiers.customerId))
      .where(and(eq(projects.id, id), eq(projects.tenantId, t))))[0];
  if (!row) throw notFound('پروژه پیدا نشد');
  if (!canViewProject(ctx, row.p, m ?? (await memberships(ctx)))) throw forbidden();
  const team = row.p.teamId ? (await ctx.db.select().from(teams).where(and(eq(teams.id, row.p.teamId), eq(teams.tenantId, t))))[0] ?? null : null;
  return { project: row.p, dossier: row.d, customer: row.c, team };
}

export async function listProjects(ctx: Ctx) {
  need(ctx, 'project.read');
  const t = tenantOf(ctx);
  const m = await memberships(ctx);
  const rows = await ctx.db.select({ p: projects, d: dossiers, c: customers, team: teams.name }).from(projects)
      .innerJoin(dossiers, eq(dossiers.id, projects.dossierId)).innerJoin(customers, eq(customers.id, dossiers.customerId))
      .leftJoin(teams, eq(teams.id, projects.teamId)).where(eq(projects.tenantId, t));
  return rows.filter((r) => canViewProject(ctx, r.p, m)).map((r) => ({
    id: r.p.id, title: r.p.title, year: r.p.year, startDate: r.p.startDate, teamId: r.p.teamId, teamName: r.team,
    dossierId: r.d.id, dossierType: r.d.type as DossierType, dossierTitle: r.d.title, customerId: r.c.id, customerName: r.c.name,
  })).sort((a, b) => b.year - a.year || a.customerName.localeCompare(b.customerName, 'fa'));
}
