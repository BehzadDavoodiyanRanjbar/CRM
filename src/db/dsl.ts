/**
 * تعریف جدول‌ها برای دو دیتابیس با یک کد: SQLite (توسعه و تست) و SQL Server (محیط واقعی).
 * نوع‌های TypeScript از SQL Server گرفته می‌شود؛ در حالت SQLite همین نام‌ها ستون‌های SQLite می‌سازند.
 * انتخاب با متغیر محیطی DB_DIALECT = sqlite (پیش‌فرض) | mssql.
 */
import * as sq from 'drizzle-orm/sqlite-core';
import * as ms from 'drizzle-orm/mssql-core';

export type Dialect = 'sqlite' | 'mssql';
export const DIALECT: Dialect = process.env.DB_DIALECT === 'mssql' ? 'mssql' : 'sqlite';
const M = DIALECT === 'mssql';

/** متن: len = حداکثر طول (برای ستون‌های ایندکس/یکتا/کلید خارجی الزامی)، بدون len = نامحدود (nvarchar(max)). */
export const str = (name: string, len?: number) => (M ? ms.nvarchar(name, { length: len ?? 'max' }) : sq.text(name)) as unknown as ReturnType<typeof ms.varchar>;
export const bool = (name: string) => (M ? ms.bit(name) : sq.integer(name, { mode: 'boolean' })) as unknown as ReturnType<typeof ms.bit>;
export const ts = (name: string) => (M ? ms.datetime2(name, { mode: 'date' }) : sq.integer(name, { mode: 'timestamp_ms' })) as unknown as ReturnType<typeof ms.datetime2<'date'>>;
export const int = (name: string) => (M ? ms.int(name) : sq.integer(name)) as unknown as ReturnType<typeof ms.int>;
/** عدد بزرگ (ریال، زمان بر حسب میلی‌ثانیه): bigint در SQL Server، چون int فقط تا ۲ میلیارد است. */
export const big = (name: string) => (M ? ms.bigint(name, { mode: 'number' }) : sq.integer(name)) as unknown as ReturnType<typeof ms.bigint<'number'>>;
export const real = (name: string) => (M ? ms.float(name) : sq.real(name)) as unknown as ReturnType<typeof ms.float>;
export const table = ((name: string, cols: unknown, extra?: unknown) => (M ? (ms.mssqlTable as Function)(name, cols, extra) : (sq.sqliteTable as Function)(name, cols, extra))) as typeof ms.mssqlTable;
export const index = ((name: string) => (M ? ms.index(name) : sq.index(name))) as typeof ms.index;
export const uniqueIndex = ((name: string) => (M ? ms.uniqueIndex(name) : sq.uniqueIndex(name))) as typeof ms.uniqueIndex;
