import './env';
// npm run setup — creates/updates the database and loads the template library.
import { migrateDb, openDb } from '../src/db';
import { parseReferenceDir, unrecognizedFiles } from '../src/lib/import';
import { writeGlobalSets } from '../src/lib/dal/templates';
import { existsSync, mkdirSync } from 'node:fs';

async function main() {
  mkdirSync('data', { recursive: true });
  const db = openDb();
  await migrateDb(db);
  console.log('پایگاه‌داده آماده است.');
  if (existsSync('reference')) {
    for (const f of await unrecognizedFiles('reference')) console.log(`  ⚠ فایل «${f}» شناخته نشد و وارد نمی‌شود (نام فایل باید شامل «عملیاتی»، «داخلی»، «مالیاتی»، «تأمین اجتماعی» یا «حسابداری» باشد).`);
    const reports = await writeGlobalSets(db, await parseReferenceDir('reference'));
    for (const r of reports) console.log(`  ${r.name}: ${r.modules} ماژول، ${r.rowItems + r.derivedItems} آیتم`);
  } else console.log('پوشه‌ی reference پیدا نشد؛ قالب‌ها وارد نشد.');
}
main().then(() => process.exit(0), (e) => { console.error('خطا:', e instanceof Error ? e.message : e); process.exit(1); });
