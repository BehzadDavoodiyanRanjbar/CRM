// npm run db:transfer — انتقال یک‌بارهٔ همهٔ داده‌های فعلی (فایل SQLite) به SQL Server.
//   پیش‌نیاز: در .env مقدارهای DB_DIALECT=mssql و DATABASE_URL تنظیم شده باشد، و `npm run setup` یک‌بار اجرا شده باشد (ساخت جدول‌ها).
//   فایل مبدأ: SQLITE_SOURCE (پیش‌فرض data/app.db). فقط روی پایگاه‌دادهٔ «خالی» اجرا می‌شود. گزینهٔ --dry فقط بررسی می‌کند و چیزی نمی‌نویسد.
import './env';
process.env.DB_DIALECT = 'mssql';
import Database from 'better-sqlite3';
import { getTableConfig } from 'drizzle-orm/mssql-core';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

async function main() {
  const dry = process.argv.includes('--dry');
  const { openDb, schema, migrateDb } = await import('../src/db');
  const src = resolve(process.env.SQLITE_SOURCE ?? 'data/app.db');
  if (!existsSync(src)) throw new Error('فایل داده‌ی فعلی پیدا نشد: ' + src);
  const lite = new Database(src, { readonly: true });
  const hasTable = (n: string) => !!lite.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(n);

  const tables = Object.values(schema).filter((x) => { try { getTableConfig(x as never); return true; } catch { return false; } }) as unknown as Parameters<typeof getTableConfig>[0][];
  // ترتیب: اول جدول‌هایی که به دیگران وابسته نیستند
  const cfg = new Map(tables.map((t) => [getTableConfig(t).name, { t, c: getTableConfig(t) }]));
  const order: string[] = []; const seen = new Set<string>();
  const visit = (n: string) => { if (seen.has(n)) return; seen.add(n); for (const fk of cfg.get(n)!.c.foreignKeys) { const d = getTableConfig(fk.reference().foreignTable as never).name; if (d !== n) visit(d); } order.push(n); };
  for (const n of cfg.keys()) visit(n);

  const db = dry ? null : openDb();
  if (db) {
    await migrateDb(db);
    if ((await db.select().from(schema.users)).length || (await db.select().from(schema.tenants)).length) throw new Error('پایگاه‌دادهٔ مقصد خالی نیست؛ برای جلوگیری از تکرار، انتقال انجام نشد.');
  }
  let total = 0;
  for (const n of order) {
    const { t, c } = cfg.get(n)!;
    if (!hasTable(n)) { console.log(`  ${n}: در مبدأ نیست (رد شد)`); continue; }
    const raw = lite.prepare(`SELECT * FROM "${n}"`).all() as Record<string, unknown>[];
    const keyOf = new Map(Object.entries(t as unknown as Record<string, { name?: string; columnType?: string }>).filter(([, v]) => v && typeof v === 'object' && 'name' in v && 'columnType' in v).map(([k, v]) => [v.name!, { key: k, type: v.columnType! }]));
    const rows = raw.map((r) => { const o: Record<string, unknown> = {}; for (const [col, val] of Object.entries(r)) { const m = keyOf.get(col); if (!m) continue; o[m.key] = val === null ? null : /DateTime|Date/i.test(m.type) ? new Date(Number(val)) : /Bit/i.test(m.type) ? !!val : val; } return o; });
    const per = Math.max(1, Math.floor(1800 / Math.max(1, c.columns.length)));
    if (!dry && rows.length) {
      const d = db as unknown as { insert(t: unknown): { values(v: unknown): Promise<unknown> } };
      await (db as unknown as { transaction<T>(f: (tx: typeof d) => Promise<T>): Promise<T> }).transaction(async (tx) => { for (let i = 0; i < rows.length; i += per) await tx.insert(t).values(rows.slice(i, i + per)); });
    }
    total += rows.length; console.log(`  ${n}: ${rows.length} ردیف${dry ? ' (آزمایشی)' : ''}`);
  }
  console.log(dry ? `بررسی انجام شد؛ ${total} ردیف قابل انتقال است.` : `انتقال کامل شد؛ ${total} ردیف.`);
  lite.close();
}
main().then(() => process.exit(0), (e) => { console.error('خطا:', e instanceof Error ? e.message : e); process.exit(1); });
