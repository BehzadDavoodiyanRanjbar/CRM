// npm run loadtest — آزمایش فشار روی پایگاه‌دادهٔ «آزمایشی» (CRM_test): چند موسسه، کارمند و مشتری می‌سازد و همزمان کاربران مجازی را اجرا می‌کند.
// تنظیم با متغیرها (اختیاری):  LT_TENANTS=5  LT_STAFF=50  LT_CUSTOMERS=100  LT_USERS=50  LT_SECONDS=30
import './env';
process.env.DB_DIALECT = process.env.DB_DIALECT ?? (process.env.TEST_DATABASE_URL ? 'mssql' : 'sqlite');
import { eq } from 'drizzle-orm';
import { schema } from '../src/db';
import type { Ctx } from '../src/lib/dal/core';
import { createTenant, createTeam, createUser, setMember } from '../src/lib/dal/admin';
import { createCustomer, createDossier, createProject, listCustomers, listProjects, loadProject } from '../src/lib/dal/crm';
import { createChecklist, getChecklist } from '../src/lib/dal/checklists';
import { buildReport, managerDashboard } from '../src/lib/dal/reports';
import { writeGlobalSets } from '../src/lib/dal/templates';
import { parseReferenceDir } from '../src/lib/import';
import { freshDb } from '../tests/helpers/world';

const N = (k: string, d: number) => Number(process.env[k] ?? d);
const TENANTS = N('LT_TENANTS', 5), STAFF = N('LT_STAFF', 50), CUSTOMERS = N('LT_CUSTOMERS', 100), USERS = N('LT_USERS', 50), SECONDS = N('LT_SECONDS', 30), THINK = N('LT_THINK_MS', 1500);   // THINK=0 → آزمایش «له‌کننده»؛ ۱۵۰۰ = رفتار واقعی کاربر
const pct = (a: number[], p: number) => a.length ? a.slice().sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * p))] : 0;

async function main() {
  const t0 = Date.now(); const lap = (m: string) => console.log(`  ${m} (${((Date.now() - t0) / 1000).toFixed(1)}s)`);
  console.log(`آماده‌سازی: ${TENANTS} موسسه × ${STAFF} کارمند × ${CUSTOMERS} مشتری`);
  const db = await freshDb();
  const library = await parseReferenceDir('reference'); await writeGlobalSets(db, library); lap('قالب‌ها بارگذاری شد');
  const admin: Ctx = { db, userId: (await db.insert(schema.users).output().values({ tenantId: null, username: 'lt_admin', passwordHash: 'x', fullName: 'a', role: 'PLATFORM_ADMIN' }))[0].id, role: 'PLATFORM_ADMIN', tenantId: null, today: '1405/08/20' };
  const set = (await db.select().from(schema.templateSets).where(eq(schema.templateSets.key, 'TAX_AUDIT')))[0];
  const mod = (await db.select().from(schema.templateModules).where(eq(schema.templateModules.setId, set.id))).sort((x, y) => x.code.localeCompare(y.code))[0];   // مثل آزمایش‌های اصلی: اولین ماژول (دارای آیتم)
  const firms: { mgr: Ctx; staff: Ctx[]; projects: string[] }[] = [];
  for (let i = 0; i < TENANTS; i++) {
    const slug = `lt${i}`;
    const t = await createTenant(admin, { name: `موسسه ${slug}`, slug, managerUsername: `${slug}_m`, managerPassword: 'Passw0rd!x', managerFullName: 'مدیر' });
    const mgr: Ctx = { db, userId: t.manager.id, role: 'FIRM_MANAGER', tenantId: t.tenant.id, today: '1405/08/20' };
    const teams = []; for (let k = 0; k < 10; k++) teams.push(await createTeam(mgr, `تیم ${k + 1}`));
    const staff: Ctx[] = [];
    for (let k = 0; k < STAFF; k++) {
      const u = await createUser(mgr, { username: `${slug}_u${k}`, password: 'Passw0rd!x', fullName: `کارمند ${k}`, role: k % 5 === 0 ? 'SUPERVISOR' : 'STAFF', jobRole: 'کارشناس' });
      staff.push({ db, userId: u.id, role: k % 5 === 0 ? 'SUPERVISOR' : 'STAFF', tenantId: t.tenant.id, today: '1405/08/20' });
      await setMember(mgr, teams[Math.floor(k / 5) % 10].id, u.id, k % 5 === 0);
    }
    const projects: string[] = [];
    for (let c = 0; c < CUSTOMERS; c++) {
      const cu = await createCustomer(mgr, { name: `شرکت ${slug}-${c}`, nationalId: String(10100000000 + c) } as never);
      const d = await createDossier(mgr, cu.id, { type: 'TAX', title: 'پرونده مالیاتی' });
      const p = await createProject(mgr, d.id, { year: 1404, startDate: '1404/01/01', teamId: teams[c % 10].id }); projects.push(p.id);
      if (c % 5 === 0) await createChecklist(mgr, p.id, { mode: 'templates', picks: [{ setKey: set.id, moduleCode: mod.code }] });
    }
    firms.push({ mgr, staff, projects }); lap(`موسسه ${i + 1} ساخته شد`);
  }

  const lat: Record<string, number[]> = {}; const errs: Record<string, number> = {};
  const rnd = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)];
  const ops: [string, (f: typeof firms[0]) => Promise<unknown>][] = [
    ['فهرست مشتریان', (f) => listCustomers(f.mgr)],
    ['فهرست پروژه‌ها (مدیر)', (f) => listProjects(f.mgr)],
    ['فهرست پروژه‌ها (کارمند)', (f) => listProjects(rnd(f.staff))],
    ['داشبورد مدیر', (f) => managerDashboard(f.mgr)],
    ['گزارش پروژه‌ها', (f) => buildReport(f.mgr, 'projects')],
    ['باز کردن پروژه', (f) => loadProject(f.mgr, rnd(f.projects))],
    ['چک‌لیست پروژه', (f) => getChecklist(f.mgr, f.projects[Math.floor(Math.random() * Math.ceil(f.projects.length / 5)) * 5] ?? f.projects[0]).catch(() => null)],
    ['ثبت مشتری جدید', (f) => createCustomer(f.mgr, { name: 'م' + Math.random() } as never)],
  ];
  // سرعت پایه: یک کاربر تنها (بدون رقابت)
  console.log('\nسرعت پایه (یک کاربر، میانه‌ی ۵ بار):');
  for (const [name, fn] of ops) { const a: number[] = []; for (let k = 0; k < 5; k++) { const s0 = performance.now(); try { await fn(firms[0]); } catch { /* ignore */ } a.push(performance.now() - s0); } console.log(`  ${name.padEnd(26)} ${pct(a, 0.5).toFixed(0)} ms`); }
  console.log(`\nآزمایش فشار: ${USERS} کاربر همزمان، ${SECONDS} ثانیه، مکث بین کارها ≈ ${THINK}ms`);
  const end = Date.now() + SECONDS * 1000; let total = 0;
  await Promise.all(Array.from({ length: USERS }, async () => {
    const f = rnd(firms);
    while (Date.now() < end) {
      const [name, fn] = rnd(ops); const s = performance.now();
      try { await fn(f); (lat[name] ??= []).push(performance.now() - s); } catch { errs[name] = (errs[name] ?? 0) + 1; }
      total++; await new Promise((r) => setTimeout(r, THINK * (0.3 + Math.random() * 1.4)));
    }
  }));
  console.log('\nعملیات                         تعداد   میانه(ms)   ۹۵٪(ms)   بیشترین   خطا');
  for (const [name] of ops) { const a = lat[name] ?? []; console.log(`${name.padEnd(28)} ${String(a.length).padStart(6)} ${pct(a, 0.5).toFixed(0).padStart(10)} ${pct(a, 0.95).toFixed(0).padStart(9)} ${Math.max(0, ...a).toFixed(0).padStart(9)} ${String(errs[name] ?? 0).padStart(6)}`); }
  const worst = Math.max(...Object.values(lat).map((a) => pct(a, 0.95)));
  console.log(`\nمجموع درخواست: ${total} (${(total / SECONDS).toFixed(1)} در ثانیه). بدترین ۹۵٪: ${worst.toFixed(0)} میلی‌ثانیه.`);
  console.log(worst < 1000 && Object.keys(errs).length === 0 ? '✅ قابل قبول' : '⚠ نیاز به بهینه‌سازی یا بررسی خطاها');
}
main().then(() => process.exit(0), (e) => { console.error('خطا:', e instanceof Error ? e.stack ?? e.message : e); process.exit(1); });
