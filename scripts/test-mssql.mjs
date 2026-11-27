// npm run test:mssql — اجرای همهٔ آزمایش‌ها روی SQL Server واقعی (پایگاه‌دادهٔ آزمایشی جدا) و چاپ خلاصهٔ کوتاه.
// تنظیم لازم در .env:  TEST_DATABASE_URL="mssql://crm_app:رمز@localhost:1433/CRM_test?encrypt=false&trustServerCertificate=true"
import { existsSync, readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
const env = { ...process.env };
if (existsSync('.env')) for (const l of readFileSync('.env', 'utf8').split(/\r?\n/)) { const m = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*"?(.*?)"?\s*$/.exec(l); if (m && !l.trim().startsWith('#') && env[m[1]] === undefined) env[m[1]] = m[2]; }
if (!env.TEST_DATABASE_URL) { console.error('در فایل .env مقدار TEST_DATABASE_URL را بگذارید (راهنما: DEPLOY-WINDOWS.md، بخش SQL Server).'); process.exit(1); }
env.DB_DIALECT = 'mssql'; env.DATABASE_URL = env.TEST_DATABASE_URL;
const r = spawnSync('npx', ['vitest', 'run', '--reporter=dot'], { env, shell: true, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
const out = (r.stdout ?? '') + (r.stderr ?? '');
const lines = out.split(/\r?\n/);
const keep = lines.filter((l) => /FAIL|Error|expected|Test Files|Tests |AssertionError|❯|×/.test(l)).slice(0, 80);
console.log(keep.join('\n') || out.slice(-3000));
console.log(r.status === 0 ? '\n✅ همهٔ آزمایش‌ها روی SQL Server موفق بود.' : '\n❌ بعضی آزمایش‌ها ناموفق بود؛ همین خروجی را برای من بفرستید.');
process.exit(r.status ?? 1);
