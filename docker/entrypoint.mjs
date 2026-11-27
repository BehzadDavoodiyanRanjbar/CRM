// اجرا هنگام شروع کانتینر برنامه: منتظر SQL Server می‌ماند، پایگاه‌داده‌ها و کاربر را (اگر نبود) می‌سازد،
// جدول‌ها را به‌روز می‌کند و سرور را بالا می‌آورد.
import sql from 'mssql';
import { spawnSync, spawn } from 'node:child_process';
const { MSSQL_SA_PASSWORD: sa, DB_APP_PASSWORD: pw, DB_HOST = 'sqlserver' } = process.env;
if (!sa || !pw) { console.error('MSSQL_SA_PASSWORD و DB_APP_PASSWORD باید در فایل .env کنار docker-compose.yml باشد.'); process.exit(1); }
let pool;
for (let i = 1; i <= 60; i++) {
  try { pool = await sql.connect({ server: DB_HOST, user: 'sa', password: sa, database: 'master', options: { encrypt: false, trustServerCertificate: true } }); break; }
  catch (e) { console.log(`منتظر SQL Server (${i}/60): ${e.message}`); await new Promise((r) => setTimeout(r, 3000)); }
}
if (!pool) { console.error('اتصال به SQL Server برقرار نشد.'); process.exit(1); }
const q = (s) => pool.request().batch(s);
for (const d of ['CRM', 'CRM_test']) await q(`IF DB_ID('${d}') IS NULL CREATE DATABASE [${d}] COLLATE Persian_100_CI_AS`);
await q(`IF SUSER_ID('crm_app') IS NULL CREATE LOGIN crm_app WITH PASSWORD = N'${pw.replace(/'/g, "''")}', CHECK_POLICY = OFF`);
for (const d of ['CRM', 'CRM_test']) await q(`USE [${d}]; IF USER_ID('crm_app') IS NULL CREATE USER crm_app FOR LOGIN crm_app; ALTER ROLE db_owner ADD MEMBER crm_app;`);
await pool.close();
const url = (d) => `mssql://crm_app:${encodeURIComponent(pw)}@${DB_HOST}:1433/${d}?encrypt=false&trustServerCertificate=true`;
process.env.DATABASE_URL = url('CRM'); process.env.TEST_DATABASE_URL = url('CRM_test');
const r = spawnSync('npm', ['run', 'setup'], { stdio: 'inherit', env: process.env, shell: true });
if (r.status !== 0) { console.error('ساخت جدول‌ها ناموفق بود.'); process.exit(1); }
const port = process.env.PORT ?? '3003';
const c = spawn('npx', ['next', 'start', '-p', port, '-H', '0.0.0.0'], { stdio: 'inherit', env: process.env, shell: true });
c.on('exit', (x) => process.exit(x ?? 0));
process.on('SIGTERM', () => c.kill('SIGTERM'));
