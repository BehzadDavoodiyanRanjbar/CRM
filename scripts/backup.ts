import './env';
// npm run backup — اگر BACKUP_COPY_DIR در .env تنظیم باشد، نسخه‌ی تازه به آنجا هم کپی می‌شود (مثلاً دیسک شبکه/اشتراکی بیرون از سرور).
// npm run backup — consistent copy of the database (+ uploaded files) into data/backups/<timestamp>/. Keeps the newest 14.
import Database from 'better-sqlite3';
import { cpSync, existsSync, mkdirSync, readdirSync, rmSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';

async function main() {
  const root = resolve(process.env.BACKUP_DIR ?? 'data/backups');
  const d = new Date(); const p = (n: number) => String(n).padStart(2, '0');
  const dir = join(root, `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`);
  if (process.env.DB_DIALECT === 'mssql') {
    // SQL Server: BACKUP DATABASE را خود سرور اجرا می‌کند و فایل را در پوشهٔ پشتیبان پیش‌فرض خودش می‌نویسد؛ سپس کپی می‌کنیم.
    const { openDb } = await import('../src/db');
    const db = openDb() as unknown as { execute(q: string, m: 'objects'): Promise<Record<string, string>[]> };
    const info = (await db.execute("SELECT DB_NAME() AS n, CAST(SERVERPROPERTY('InstanceDefaultBackupPath') AS nvarchar(512)) AS p", 'objects'))[0];
    const stamp = dir.slice(root.length + 1);
    const base = String(info.p).replace(/[\\/]+$/, ''); const bak = `${base}${base.startsWith('/') ? '/' : '\\'}${info.n}_${stamp}.bak`;
    const run = (opts: string) => db.execute(`BACKUP DATABASE [${info.n}] TO DISK = N'${bak.replace(/'/g, "''")}' WITH ${opts}`, 'objects').catch((e: unknown) => { if (!/no result|not return/i.test(String(e))) throw e; });
    try { await run('INIT, COMPRESSION, CHECKSUM'); } catch { await run('INIT, CHECKSUM'); }   // نسخه‌های Express ممکن است فشرده‌سازی را نپذیرند
    mkdirSync(dir, { recursive: true });
    if (!existsSync(bak)) { console.error('فایل پشتیبان ساخته شد ولی از این حساب قابل دسترسی نیست: ' + bak); process.exit(1); }
    cpSync(bak, join(dir, 'app.bak'));
  } else {
    const dbFile = resolve(process.env.DATABASE_PATH ?? 'data/app.db');
    if (!existsSync(dbFile)) { console.error('پایگاه‌داده پیدا نشد: ' + dbFile); process.exit(1); }
    mkdirSync(dir, { recursive: true });
    const src = new Database(dbFile, { readonly: true });
    await src.backup(join(dir, 'app.db'));   // safe even while the app is running
    src.close();
  }
  const up = resolve(process.env.UPLOAD_DIR ?? 'data/uploads');
  if (existsSync(up)) cpSync(up, join(dir, 'uploads'), { recursive: true });
  const olds = readdirSync(root).map((n) => join(root, n)).filter((x) => statSync(x).isDirectory()).sort();
  for (const old of olds.slice(0, Math.max(0, olds.length - 14))) rmSync(old, { recursive: true, force: true });
  console.log('پشتیبان ساخته شد: ' + dir);
  const extra = process.env.BACKUP_COPY_DIR?.trim();
  if (extra) {
    try {
      const dest = resolve(extra); mkdirSync(dest, { recursive: true });
      cpSync(dir, join(dest, dir.slice(root.length + 1)), { recursive: true });
      const o2 = readdirSync(dest).map((n) => join(dest, n)).filter((x) => statSync(x).isDirectory()).sort();
      for (const old of o2.slice(0, Math.max(0, o2.length - 30))) rmSync(old, { recursive: true, force: true });
      console.log('کپی بیرونی انجام شد: ' + dest);
    } catch (e) { console.error('هشدار: کپی بیرونی ناموفق بود (پشتیبان محلی سالم است):', e instanceof Error ? e.message : e); process.exit(2); }
  }
}
main().then(() => process.exit(0), (e) => { console.error('خطا در پشتیبان‌گیری:', e instanceof Error ? e.message : e); process.exit(1); });
