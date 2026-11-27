// آزمایش روی SQL Server واقعی: پایگاه‌دادهٔ آزمایشی در هر makeWorld از نو ساخته می‌شود (هرگز روی پایگاه‌دادهٔ اصلی اجرا نمی‌شود).
import { migrateDb, openDb, type Db } from '@/db';

let cached: Db | null = null;
export async function freshMssql(): Promise<Db> {
  const url = process.env.TEST_DATABASE_URL;
  if (!url) throw new Error('TEST_DATABASE_URL تنظیم نشده است (باید به یک پایگاه‌دادهٔ جداگانهٔ آزمایشی اشاره کند).');
  const name = (() => { try { return new URL(url).pathname.replace(/^\//, ''); } catch { return ''; } })();
  if (!/test/i.test(name)) throw new Error(`نام پایگاه‌دادهٔ آزمایشی باید شامل «test» باشد (الان: «${name}»)؛ برای حفاظت از داده‌های اصلی متوقف شد.`);
  const db = (cached ??= openDb(url));
  const x = db as unknown as { execute(q: string, m: 'objects'): Promise<unknown> };
  await x.execute(`DECLARE @s nvarchar(max)=N'';
SELECT @s += 'ALTER TABLE [' + OBJECT_SCHEMA_NAME(parent_object_id) + '].[' + OBJECT_NAME(parent_object_id) + '] DROP CONSTRAINT [' + name + '];' FROM sys.foreign_keys; EXEC(@s);
SET @s = N''; SELECT @s += 'DROP TABLE [' + SCHEMA_NAME(schema_id) + '].[' + name + '];' FROM sys.tables; EXEC(@s);`, 'objects').catch(() => undefined);
  await migrateDb(db);
  return db;
}
