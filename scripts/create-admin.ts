import './env';
// Creates the first platform admin if none exists (asks for username/password in the terminal). Skipped when one exists.
import bcrypt from 'bcryptjs';
import { createInterface } from 'node:readline/promises';
import { eq } from 'drizzle-orm';
import { migrateDb, openDb, schema } from '../src/db';

async function main() {
  const db = openDb();
  await migrateDb(db);
  if ((await db.select().from(schema.users).where(eq(schema.users.role, 'PLATFORM_ADMIN')))[0]) { console.log('مدیر سامانه از قبل وجود دارد.'); return; }
  if (!process.stdin.isTTY && !process.env.ADMIN_USERNAME) { console.log('مدیر سامانه ساخته نشده است؛ «npm run create-admin» را در ترمینال اجرا کنید.'); return; }
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const username = (process.env.ADMIN_USERNAME ?? await rl.question('نام کاربری مدیر سامانه (انگلیسی): ')).trim();
  const password = process.env.ADMIN_PASSWORD ?? await rl.question('گذرواژه (حداقل ۸ نویسه): ');
  rl.close();
  if (!/^[a-zA-Z0-9._-]{3,40}$/.test(username)) { console.error('نام کاربری نامعتبر است.'); process.exit(1); }
  if (password.length < 8) { console.error('گذرواژه باید حداقل ۸ نویسه باشد.'); process.exit(1); }
  await db.insert(schema.users).values({ tenantId: null, username, passwordHash: bcrypt.hashSync(password, 10), fullName: 'مدیر سامانه', role: 'PLATFORM_ADMIN' });
  console.log('مدیر سامانه ساخته شد: ' + username);
}
main().then(() => process.exit(0), (e) => { console.error('خطا:', e instanceof Error ? e.message : e); process.exit(1); });
