import './env';
// npm run db:seed — demo data (refuses to run in production). Idempotent: does nothing if the demo firm exists.
import { eq } from 'drizzle-orm';
import { migrateDb, openDb, schema } from '../src/db';
import { createTeam, createTenant, createUser, setMember } from '../src/lib/dal/admin';
import { createCustomer, createDossier, createProject } from '../src/lib/dal/crm';
import type { Ctx } from '../src/lib/dal/core';
import { createClientUser } from '../src/lib/dal/portal';
import bcrypt from 'bcryptjs';

if (process.env.NODE_ENV === 'production') { console.error('اجرای داده‌ی آزمایشی در حالت production ممنوع است.'); process.exit(1); }
async function main() {
const db = openDb();
await migrateDb(db);
const DEMO_PW = 'Demo@12345';

let admin = (await db.select().from(schema.users).where(eq(schema.users.username, 'admin')))[0];
if (!admin) admin = (await db.insert(schema.users).output().values({ tenantId: null, username: 'admin', passwordHash: bcrypt.hashSync(DEMO_PW, 10), fullName: 'مدیر سامانه', role: 'PLATFORM_ADMIN' }))[0];
if ((await db.select().from(schema.tenants).where(eq(schema.tenants.slug, 'demo')))[0]) { console.log('داده‌ی آزمایشی از قبل وجود دارد.'); process.exit(0); }

const adminCtx: Ctx = { db, userId: admin.id, role: 'PLATFORM_ADMIN', tenantId: null };
const t = await createTenant(adminCtx, { name: 'موسسه حسابرسی نمونه', slug: 'demo', managerUsername: 'manager', managerPassword: DEMO_PW, managerFullName: 'مدیر موسسه' });
const mgr: Ctx = { db, userId: t.manager.id, role: 'FIRM_MANAGER', tenantId: t.tenant.id };
const sup = await createUser(mgr, { username: 'supervisor', password: DEMO_PW, fullName: 'سرپرست نمونه', role: 'SUPERVISOR', jobRole: 'سرپرست حسابداری' });
const staff = await createUser(mgr, { username: 'staff', password: DEMO_PW, fullName: 'کارشناس نمونه', role: 'STAFF', jobRole: 'کارشناس مالیاتی' });
const team = await createTeam(mgr, 'تیم الف');
await setMember(mgr, team.id, sup.id, true); await setMember(mgr, team.id, staff.id, false);
const c = await createCustomer(mgr, { name: 'شرکت نمونه صنعتی', nationalId: '10100000000', phone: '02100000000' });
const d = await createDossier(mgr, c.id, { type: 'TAX', title: 'پرونده مالیاتی' });
await createProject(mgr, d.id, { year: 1403, startDate: '1403/01/01', teamId: team.id });
await createClientUser(mgr, c.id, { username: 'client', password: DEMO_PW, fullName: 'نماینده‌ی مشتری نمونه' });
console.log('داده‌ی آزمایشی ساخته شد. کاربران: admin / manager / supervisor / staff / client');

}
main().then(() => process.exit(0), (e) => { console.error("خطا:", e instanceof Error ? e.message : e); process.exit(1); });
