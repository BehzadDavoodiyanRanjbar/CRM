process.env.MAIL_AUTOFLUSH = '0';
process.env.SESSION_SECRET ??= 'test-secret-test-secret-test-secret-test-secret';
import { beforeAll, describe, expect, it } from 'vitest';
import ExcelJS from 'exceljs';
import { readFileSync } from 'node:fs';
import { makeWorld, type World } from './helpers/world';
import { DalError } from '@/lib/dal/core';
import { importChecklistFromExcel } from '@/lib/dal/checklist-import';
import { getSet, listSets } from '@/lib/dal/templates';
import { parseChecklistXlsx } from '@/lib/import/custom-xlsx';

let w: World;
const codeOf = async (fn: () => unknown) => { try { await fn(); } catch (e) { return e instanceof DalError ? e.code : 'OTHER:' + String(e); } return 'OK'; };
const book = async (build: (wb: ExcelJS.Workbook) => void) => { const wb = new ExcelJS.Workbook(); build(wb); return Buffer.from(await wb.xlsx.writeBuffer()); };
beforeAll(async () => { w = await makeWorld(); });

describe('checklist import from Excel', () => {
  it('the shipped sample file imports: sheets→sections, «بخش» column splits a sheet, input columns parsed', async () => {
    const p = await parseChecklistXlsx(readFileSync('public/checklist-sample.xlsx'));
    expect(p.modules.map((m) => m.title)).toEqual(['کنترل‌های اولیه', 'ارزش افزوده', 'حقوق']);
    const it0 = p.modules[0].items[0]; expect(it0.code).toBe('A-01'); expect(it0.role).toBe('حسابدار ارشد'); expect(it0.columns.map((c) => c.l)).toEqual(['وضعیت', 'توضیحات', 'مستندات']); expect(it0.columns[0].o).toEqual(['انجام شد', 'انجام نشد', 'نامربوط']);
    const r = await importChecklistFromExcel(w.a.manager, { name: 'نمونه', category: 'حسابداری', bytes: readFileSync('public/checklist-sample.xlsx') });
    expect(r.modules).toBe(3); expect(r.items).toBe(5);
    const g = await getSet(w.a.manager, r.setId); expect(g.modules.length).toBe(3);
  });
  it('works without a header row (first column), skips hidden/empty sheets, reports warnings', async () => {
    const buf = await book((wb) => { const a = wb.addWorksheet('الف'); a.addRow(['آیتم یک']); a.addRow(['آیتم دو']); const h = wb.addWorksheet('پنهان'); h.addRow(['x']); h.state = 'hidden'; wb.addWorksheet('خالی'); });
    const p = await parseChecklistXlsx(buf); expect(p.modules).toHaveLength(1); expect(p.modules[0].items.map((i) => i.title)).toEqual(['آیتم یک', 'آیتم دو']); expect(p.warnings.some((x) => x.includes('سرتیتر'))).toBe(true);
  });
  it('rejects non-xlsx, empty workbooks, duplicate names; manager only; tenant isolated', async () => {
    expect(await codeOf(() => importChecklistFromExcel(w.a.manager, { name: 'bad', bytes: Buffer.from('not excel') }))).toBe('INVALID');
    const emptyBook = await book((wb) => { wb.addWorksheet('a'); });
    expect(await codeOf(() => importChecklistFromExcel(w.a.manager, { name: 'empty', bytes: emptyBook }))).toBe('INVALID');
    const ok = await book((wb) => { const a = wb.addWorksheet('a'); a.addRow(['عنوان']); a.addRow(['q']); });
    await importChecklistFromExcel(w.a.manager, { name: 'یکتا', bytes: ok });
    expect(await codeOf(() => importChecklistFromExcel(w.a.manager, { name: 'یکتا', bytes: ok }))).toBe('INVALID');
    expect(await codeOf(() => importChecklistFromExcel(w.a.staff, { name: 'z', bytes: ok }))).toBe('FORBIDDEN');
    expect((await listSets(w.b.manager)).some((s) => s.name === 'یکتا')).toBe(false);
  });
  it('atomic: a failure leaves nothing behind; long titles are cut with a warning; big files are handled', async () => {
    const big = await book((wb) => { const a = wb.addWorksheet('big'); a.addRow(['عنوان']); for (let i = 0; i < 1200; i++) a.addRow(['آیتم ' + i]); a.addRow(['ط'.repeat(700)]); });
    const r = await importChecklistFromExcel(w.a.manager, { name: 'بزرگ', bytes: big }); expect(r.items).toBe(1201); expect(r.warnings.some((x) => x.includes('کوتاه'))).toBe(true);
    const before = (await listSets(w.a.manager)).length;
    expect(await codeOf(() => importChecklistFromExcel(w.a.manager, { name: 'x'.repeat(300), bytes: big }))).toBe('INVALID');
    expect((await listSets(w.a.manager)).length).toBe(before);
  });
});
