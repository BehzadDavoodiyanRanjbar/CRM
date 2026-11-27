import Database from 'better-sqlite3';
import { drizzle as drizzleSqlite } from 'drizzle-orm/better-sqlite3';
import { migrate as migrateSqlite } from 'drizzle-orm/better-sqlite3/migrator';
import { drizzle as drizzleMssql, getMsSqlConnectionParams, type NodeMsSqlDatabase } from 'drizzle-orm/node-mssql';
import { migrate as migrateMssql } from 'drizzle-orm/node-mssql/migrator';
import { SQLiteDeleteBase, SQLiteInsertBuilder, SQLiteUpdateBase } from 'drizzle-orm/sqlite-core';
import { AsyncLocalStorage } from 'node:async_hooks';
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { DIALECT } from './dsl';
import * as schema from './schema';

/**
 * نوع دیتابیس از SQL Server گرفته می‌شود؛ در حالت SQLite (توسعه/تست) همان رابط را با تفاوت‌های جزئی (ببینید helpers.ts) اجرا می‌کند.
 * انتخاب با DB_DIALECT = sqlite | mssql؛ آدرس اتصال: SQLite → DATABASE_PATH، SQL Server → DATABASE_URL.
 */
export type Db = NodeMsSqlDatabase;

/**
 * SQL Server با OUTPUT ردیف‌های درج/ویرایش‌شده را برمی‌گرداند، SQLite با RETURNING. کل کد از `.output()` استفاده می‌کند؛
 * در SQLite همین نام به `.returning()` وصل می‌شود (فقط توسعه/تست).
 */
for (const C of [SQLiteUpdateBase, SQLiteDeleteBase] as unknown as { prototype: Record<string, unknown> }[]) {
  if (!C.prototype.output) C.prototype.output = function (this: { returning(): unknown }) { return this.returning(); };
}
/** insert(t).output().values(v) ← SQL Server؛ در SQLite معادل insert(t).values(v).returning() */
(SQLiteInsertBuilder.prototype as unknown as Record<string, unknown>).output = function (this: { values(v: unknown): { returning(): unknown } }) {
  const self = this; return { values: (v: unknown) => self.values(v).returning() };
};
export { DIALECT };

/** SQLite: فایل یا ':memory:' */
export function openDb(target?: string): Db {
  if (DIALECT === 'mssql') {
    const base = getMsSqlConnectionParams(target ?? mssqlUrl());
    // اندازه‌ی استخر اتصال (پیش‌فرض ۲۰) با MSSQL_POOL_MAX قابل تنظیم است؛ مهلت هر پرس‌وجو ۶۰ ثانیه.
    const cfg = typeof base === 'string' ? base : { ...base, pool: { max: Number(process.env.MSSQL_POOL_MAX ?? 20), min: 2, idleTimeoutMillis: 30000 }, requestTimeout: 60000 };
    return drizzleMssql({ connection: cfg as never }) as unknown as Db;
  }
  const file = target ?? process.env.DATABASE_PATH ?? 'data/app.db';
  if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true });
  const sqlite = new Database(file);
  sqlite.pragma('journal_mode = WAL');
  sqlite.pragma('foreign_keys = ON');
  const db = drizzleSqlite({ client: sqlite });
  installAsyncTransaction(db, sqlite);
  return db as unknown as Db;
}

export function mssqlUrl(): string {
  const u = process.env.DATABASE_URL;
  if (!u) throw new Error('DATABASE_URL برای SQL Server تنظیم نشده است (فایل .env)');
  return u;
}

/** اجرای مهاجرت‌های پوشه‌ی drizzle/<dialect> (فایل‌ها یک‌بار با drizzle-kit ساخته شده‌اند). */
export async function migrateDb(db: Db) {
  const migrationsFolder = join(process.cwd(), 'drizzle', DIALECT);
  if (DIALECT === 'mssql') await migrateMssql(db as never, { migrationsFolder });
  else migrateSqlite(db as never, { migrationsFolder });
}

/**
 * better-sqlite3 فقط تراکنش همزمان (sync) می‌شناسد، ولی لایه‌ی داده async است (مثل SQL Server).
 * این تابع db.transaction را با نسخه‌ی async جایگزین می‌کند: BEGIN/COMMIT/ROLLBACK دستی، با قفل تا تراکنش‌ها
 * پشت سر هم اجرا شوند و فراخوانی تودرتو در همان جریان به‌صورت صاف‌شده (بدون تراکنش جدید) اجرا شود.
 * فقط برای توسعه و تست است؛ در SQL Server تراکنش‌های واقعی دیتابیس استفاده می‌شود.
 */
function installAsyncTransaction(db: unknown, sqlite: Database.Database) {
  const als = new AsyncLocalStorage<boolean>(); let tail: Promise<unknown> = Promise.resolve();
  (db as { transaction: unknown }).transaction = async (fn: (tx: unknown) => Promise<unknown>) => {
    if (als.getStore()) return fn(db);
    const run = async () => {
      sqlite.exec('BEGIN IMMEDIATE');
      try { const r = await als.run(true, () => fn(db)); sqlite.exec('COMMIT'); return r; } catch (e) { sqlite.exec('ROLLBACK'); throw e; }
    };
    const p = tail.then(run, run); tail = p.catch(() => undefined); return p;
  };
}

const g = globalThis as unknown as { __crmDb?: Db };

/** Process-wide connection (survives Next.js hot reload). مهاجرت‌ها در شروع سرور (instrumentation) و با `npm run setup` اجرا می‌شود. */
export function getDb(): Db {
  if (!g.__crmDb) g.__crmDb = openDb();
  return g.__crmDb;
}

/** بستن و فراموش‌کردن اتصال فعلی؛ فراخوانی بعدی getDb اتصال تازه می‌سازد (بعد از شکست اتصال به SQL Server). */
export async function resetDb(): Promise<void> {
  const d = g.__crmDb as unknown as { $client?: { close?: () => unknown } } | undefined;
  g.__crmDb = undefined;
  try { await d?.$client?.close?.(); } catch { /* اتصال ناموفق بود؛ بستنش مهم نیست */ }
}

export { schema };
