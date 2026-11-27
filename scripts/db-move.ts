// انتقال داده بین دو سرور (هر دو نوع پایگاه‌داده):
//   npm run db:export   → فایل data/export/crm-export.ndjson را از پایگاه‌داده‌ی فعلی (.env) می‌سازد (فقط می‌خواند).
//   npm run db:import   → همان فایل را در پایگاه‌داده‌ی «خالی» سرور جدید می‌نویسد (پیش‌نیاز: npm run setup).
//   npm run db:import -- --dry  → فقط بررسی، بدون نوشتن.   مسیر فایل دلخواه: --file=مسیر
import './env';
import { createWriteStream, createReadStream, existsSync, mkdirSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { dirname, resolve } from 'node:path';

const arg = (k: string) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3);
const file = resolve(arg('file') ?? 'data/export/crm-export.ndjson');
const mode = process.argv[2];
const dry = process.argv.includes('--dry');

async function main() {
  if (mode !== 'export' && mode !== 'import') throw new Error('استفاده: export یا import');
  const dialect = process.env.DB_DIALECT === 'mssql' ? 'mssql' : 'sqlite';
  const core = (await import(dialect === 'mssql' ? 'drizzle-orm/mssql-core' : 'drizzle-orm/sqlite-core')) as unknown as { getTableConfig: (t: unknown) => { name: string; foreignKeys: { reference(): { foreignTable: unknown } }[]; columns: unknown[] } };
  const { openDb, schema, migrateDb } = await import('../src/db');
  const tables = Object.values(schema).filter((x) => { try { core.getTableConfig(x); return true; } catch { return false; } });
  const cfg = new Map(tables.map((t) => [core.getTableConfig(t).name, { t: t as unknown as Record<string, unknown>, c: core.getTableConfig(t) }]));
  const order: string[] = []; const seen = new Set<string>();
  const visit = (n: string) => { if (seen.has(n)) return; seen.add(n); for (const fk of cfg.get(n)!.c.foreignKeys) { const d = core.getTableConfig(fk.reference().foreignTable).name; if (d !== n) visit(d); } order.push(n); };
  for (const n of cfg.keys()) visit(n);
  const kinds = (n: string) => Object.entries(cfg.get(n)!.t).filter(([, v]) => v && typeof v === 'object' && 'name' in v && 'columnType' in v).map(([k, v]) => ({ key: k, type: String((v as { columnType: string }).columnType) }));
  const db = openDb() as unknown as { select(): { from(t: unknown): Promise<Record<string, unknown>[]> }; insert(t: unknown): { values(v: unknown): Promise<unknown> }; transaction<T>(f: (tx: never) => Promise<T>): Promise<T> };

  if (mode === 'export') {
    mkdirSync(dirname(file), { recursive: true });
    const out = createWriteStream(file); let total = 0;
    out.write(JSON.stringify({ header: true, version: 1, at: new Date().toISOString(), tables: order }) + '\n');
    for (const n of order) {
      const rows = await db.select().from(cfg.get(n)!.t);
      for (let i = 0; i < rows.length; i += 200) out.write(JSON.stringify({ t: n, r: rows.slice(i, i + 200) }) + '\n');
      total += rows.length; console.log(`  ${n}: ${rows.length} ردیف`);
    }
    await new Promise<void>((r) => out.end(r));
    console.log(`\nصادرات کامل شد؛ ${total} ردیف.\nفایل: ${file}\n(پوشه‌ی data/uploads را هم جداگانه کپی کنید.)`);
    return;
  }

  if (!existsSync(file)) throw new Error('فایل صادرات پیدا نشد: ' + file);
  if (!dry) {
    await migrateDb(db as never);
    const u = await db.select().from((schema as unknown as Record<string, unknown>).users); const t = await db.select().from((schema as unknown as Record<string, unknown>).tenants);
    if (u.length || t.length) throw new Error('پایگاه‌داده‌ی مقصد خالی نیست؛ برای جلوگیری از تکرار، انتقال انجام نشد.');
  }
  const counts = new Map<string, number>(); const batches: { t: string; r: Record<string, unknown>[] }[] = [];
  for await (const line of createInterface({ input: createReadStream(file, 'utf8'), crlfDelay: Infinity })) {
    if (!line.trim()) continue; const j = JSON.parse(line);
    if (j.header) continue;
    if (!cfg.has(j.t)) { console.log(`  ${j.t}: در این نسخه نیست (رد شد)`); continue; }
    const ks = kinds(j.t);
    const rows = (j.r as Record<string, unknown>[]).map((r) => { const o: Record<string, unknown> = { ...r }; for (const { key, type } of ks) { const v = o[key]; if (v == null) continue; if (/Date|Timestamp/i.test(type) && typeof v !== 'object') o[key] = new Date(v as string | number); } return o; });
    counts.set(j.t, (counts.get(j.t) ?? 0) + rows.length); batches.push({ t: j.t, r: rows });
  }
  if (!dry) {
    await db.transaction(async (tx) => {
      const d = tx as unknown as typeof db;
      for (const n of order) for (const b of batches.filter((x) => x.t === n)) {
        const per = Math.max(1, Math.floor(1800 / Math.max(1, cfg.get(n)!.c.columns.length)));
        for (let i = 0; i < b.r.length; i += per) await d.insert(cfg.get(n)!.t).values(b.r.slice(i, i + per));
      }
    });
  }
  let total = 0; for (const n of order) if (counts.has(n)) { total += counts.get(n)!; console.log(`  ${n}: ${counts.get(n)} ردیف${dry ? ' (آزمایشی)' : ''}`); }
  console.log(dry ? `بررسی انجام شد؛ ${total} ردیف قابل انتقال است.` : `ورود داده کامل شد؛ ${total} ردیف.`);
}
main().then(() => process.exit(0), (e) => { console.error('خطا:', e instanceof Error ? e.message : e); process.exit(1); });
