import './env';
// npm run import:templates — loads every reference file in ./reference into the template library (idempotent).
import { existsSync } from 'node:fs';
import { migrateDb, openDb } from '../src/db';
import { parseReferenceDir, unrecognizedFiles } from '../src/lib/import';
import { writeGlobalSets } from '../src/lib/dal/templates';

const dir = process.argv[2] ?? 'reference';
if (!existsSync(dir)) { console.error(`پوشه‌ی «${dir}» پیدا نشد.`); process.exit(1); }

async function main() {
  for (const f of await unrecognizedFiles(dir)) console.log(`  ⚠ فایل «${f}» شناخته نشد و وارد نمی‌شود. نام فایل باید یکی از واژه‌های «حسابداری»، «مالیاتی»، «تأمین اجتماعی»، «داخلی» یا «عملیاتی» را داشته باشد.`);
  const sets = await parseReferenceDir(dir);
  const db = openDb();
  await migrateDb(db);
  const reports = await writeGlobalSets(db, sets);
  console.log('قالب‌ها با موفقیت وارد شد:');
  for (const r of reports) console.log(`  ${r.name.padEnd(34)} ماژول: ${String(r.modules).padStart(3)}   آیتم (ردیف‌های فایل): ${String(r.rowItems).padStart(4)}   آیتم سطح‌ماژول: ${String(r.derivedItems).padStart(3)}`);
  for (const r of reports) for (const w of r.warnings) console.log(`  ⚠ ${w}`);
  if (reports.some((r) => r.key === 'INTERNAL_AUDIT' && r.modules === 0)) {
    console.log('\nیادآوری: فایل درست «چک‌لیست حسابرسی داخلی» هنوز لازم است. آن را در پوشه‌ی reference بگذارید و دوباره «npm run import:templates» را اجرا کنید.');
  }
}

main().then(() => process.exit(0), (e) => { console.error('خطا در ایمپورت:', e instanceof Error ? e.message : e); process.exit(1); });
