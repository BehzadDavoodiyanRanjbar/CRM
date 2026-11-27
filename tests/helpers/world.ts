import { schema, migrateDb, openDb, DIALECT, type Db } from '@/db';
import { freshMssql } from './mssql';
import { eq } from 'drizzle-orm';
import { parseReferenceDir } from '@/lib/import';
import { writeGlobalSets } from '@/lib/dal/templates';
import { createTenant, createTeam, createUser, setMember } from '@/lib/dal/admin';
import { createCustomer, createDossier, createProject } from '@/lib/dal/crm';
import { createChecklist } from '@/lib/dal/checklists';
import type { Ctx } from '@/lib/dal/core';
import type { Role } from '@/lib/permissions';

export const TODAY = '1403/02/12';
export const PW = 'Passw0rd!x';

export interface Firm {
  tenantId: string;
  manager: Ctx; sup: Ctx; sup2: Ctx; staff: Ctx; staff2: Ctx;
  teamId: string; otherTeamId: string;
  customerId: string; dossierId: string; projectId: string;
  taxSetId: string; moduleCode: string;
}
export interface World { db: Db; admin: Ctx; a: Firm; b: Firm }

const ctxOf = (db: Db, userId: string, role: Role, tenantId: string | null): Ctx => ({ db, userId, role, tenantId, today: TODAY });

let libraryPromise: ReturnType<typeof parseReferenceDir> | null = null;

async function makeFirm(db: Db, admin: Ctx, slug: string): Promise<Firm> {
  const t = await createTenant(admin, { name: `موسسه ${slug}`, slug, managerUsername: `${slug}_mgr`, managerPassword: PW, managerFullName: `مدیر ${slug}` });
  const tenantId = t.tenant.id;
  const manager = ctxOf(db, t.manager.id, 'FIRM_MANAGER', tenantId);
  const mk = async (u: string, role: Role, job: string) => ctxOf(db, (await createUser(manager, { username: `${slug}_${u}`, password: PW, fullName: `${u} ${slug}`, role, jobRole: job })).id, role, tenantId);
  const sup = await mk('sup', 'SUPERVISOR', 'سرپرست'), sup2 = await mk('sup2', 'SUPERVISOR', 'سرپرست');
  const staff = await mk('staff', 'STAFF', 'کارشناس'), staff2 = await mk('staff2', 'STAFF', 'کارشناس');
  const team = await createTeam(manager, `تیم الف ${slug}`), other = await createTeam(manager, `تیم ب ${slug}`);
  await setMember(manager, team.id, sup.userId, true); await setMember(manager, team.id, staff.userId, false);
  await setMember(manager, other.id, sup2.userId, true); await setMember(manager, other.id, staff2.userId, false);
  const cust = await createCustomer(manager, { name: `شرکت نمونه ${slug}` } as never);
  const dossier = await createDossier(manager, cust.id, { type: 'TAX', title: 'پرونده مالیاتی' });
  const project = await createProject(manager, dossier.id, { year: 1403, startDate: '1403/01/01', teamId: team.id });
  const set = (await db.select().from(schema.templateSets).where(eq(schema.templateSets.key, 'TAX_AUDIT')))[0]!;
  const mod = (await db.select().from(schema.templateModules).where(eq(schema.templateModules.setId, set.id))).sort((x, y) => x.code.localeCompare(y.code))[0];
  return { tenantId, manager, sup, sup2, staff, staff2, teamId: team.id, otherTeamId: other.id, customerId: cust.id, dossierId: dossier.id, projectId: project.id, taxSetId: set.id, moduleCode: mod.code };
}

/** پایگاه‌داده‌ی تازه و خالی (SQLite در حافظه، یا CRM_test در SQL Server) با همه‌ی جدول‌ها. */
export async function freshDb(): Promise<Db> {
  if (DIALECT === 'mssql') return freshMssql();
  const d = openDb(':memory:'); await migrateDb(d); return d;
}

/** Fresh in-memory database with the real template library and two isolated firms (A has a built checklist). */
export async function makeWorld(): Promise<World> {
  const db = await freshDb();
  libraryPromise ??= parseReferenceDir('reference');
  await writeGlobalSets(db, await libraryPromise);
  const adminRow = (await db.insert(schema.users).output().values({ tenantId: null, username: 'platform', passwordHash: 'x', fullName: 'مدیر سامانه', role: 'PLATFORM_ADMIN' }))[0];
  const admin = ctxOf(db, adminRow.id, 'PLATFORM_ADMIN', null);
  const a = await makeFirm(db, admin, 'alpha');
  const b = await makeFirm(db, admin, 'beta');
  for (const f of [a, b]) await createChecklist(f.manager, f.projectId, { mode: 'templates', picks: [{ setKey: f.taxSetId, moduleCode: f.moduleCode }] });
  return { db, admin, a, b };
}
